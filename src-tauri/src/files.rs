use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

const MAX_MARKDOWN_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedDocument {
    pub path: String,
    pub file_name: String,
    pub dir_path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryEntry {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileError {
    pub code: String,
    pub message: String,
}

impl FileError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

pub fn is_supported_markdown_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "md" | "markdown" | "mdown" | "txt"
    )
}

pub fn is_supported_html_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(ext.to_ascii_lowercase().as_str(), "html" | "htm")
}

pub fn is_supported_image_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp"
    )
}

pub fn strip_win32_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(s) = path.to_str() {
            if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{stripped}"));
            }
            if let Some(stripped) = s.strip_prefix(r"\\?\") {
                return PathBuf::from(stripped);
            }
        }
    }
    path
}

pub fn sanitize_file_name(raw: &str, fallback_ext: &str) -> String {
    let trimmed = raw.trim();
    let mut cleaned = String::with_capacity(trimmed.len().max(16));
    for ch in trimmed.chars() {
        let invalid = matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
            || ch.is_control();
        if !invalid {
            cleaned.push(ch);
        }
    }
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    let base = if cleaned.is_empty() {
        "Untitled".to_string()
    } else {
        cleaned
    };
    let path = Path::new(&base);
    if is_supported_markdown_path(path) {
        base
    } else {
        format!("{base}.{fallback_ext}")
    }
}

pub fn canonicalize_existing_markdown(raw_path: &str) -> Result<PathBuf, FileError> {
    let path = PathBuf::from(raw_path.trim());
    if !path.exists() {
        return Err(FileError::new(
            "NOT_FOUND",
            format!("File does not exist: {}", path.display()),
        ));
    }
    if !path.is_file() {
        return Err(FileError::new(
            "NOT_A_FILE",
            "Selected item is not a file.",
        ));
    }
    if !is_supported_markdown_path(&path) {
        return Err(FileError::new(
            "UNSUPPORTED_EXTENSION",
            "Only .md, .markdown, .mdown, and .txt files are supported.",
        ));
    }

    let canonical = fs::canonicalize(&path)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;
    Ok(canonical)
}

pub fn atomic_write_utf8(target: &Path, content: &str) -> Result<(), FileError> {
    let parent = target
        .parent()
        .ok_or_else(|| FileError::new("WRITE_ERROR", "Missing parent directory"))?;
    if !parent.exists() {
        fs::create_dir_all(parent)
            .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    }

    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document");
    let tmp_path = parent.join(format!(".{file_name}.{}.tmp", std::process::id()));

    fs::write(&tmp_path, content.as_bytes())
        .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;

    if fs::rename(&tmp_path, target).is_err() {
        let fallback = fs::write(target, content.as_bytes());
        let _ = fs::remove_file(&tmp_path);
        fallback.map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    }
    Ok(())
}

pub fn read_markdown_document(app: &AppHandle, raw_path: &str) -> Result<OpenedDocument, FileError> {
    let canonical = canonicalize_existing_markdown(raw_path)?;

    let meta = fs::metadata(&canonical)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;
    if meta.len() > MAX_MARKDOWN_BYTES {
        return Err(FileError::new(
            "TOO_LARGE",
            "File exceeds 50 MB viewer limit.",
        ));
    }

    let bytes = fs::read(&canonical)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;

    let content = decode_markdown_bytes(&bytes);

    let parent_dir = canonical
        .parent()
        .ok_or_else(|| FileError::new("READ_ERROR", "Missing parent directory"))?;

    let _ = app.asset_protocol_scope().allow_directory(parent_dir, true);

    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.md")
        .to_string();

    Ok(OpenedDocument {
        path: canonical.to_string_lossy().into_owned(),
        file_name,
        dir_path: parent_dir.to_string_lossy().into_owned(),
        content,
    })
}

pub fn save_markdown_document(
    app: &AppHandle,
    raw_path: &str,
    content: &str,
) -> Result<OpenedDocument, FileError> {
    if content.len() as u64 > MAX_MARKDOWN_BYTES {
        return Err(FileError::new(
            "TOO_LARGE",
            "Document exceeds 50 MB save limit.",
        ));
    }

    let path = PathBuf::from(raw_path.trim());
    if !is_supported_markdown_path(&path) {
        return Err(FileError::new(
            "UNSUPPORTED_EXTENSION",
            "Only .md, .markdown, .mdown, and .txt files can be saved.",
        ));
    }

    let parent_dir = path
        .parent()
        .ok_or_else(|| FileError::new("WRITE_ERROR", "Invalid save path"))?;
    if !parent_dir.exists() {
        fs::create_dir_all(parent_dir)
            .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    }
    let canon_parent = fs::canonicalize(parent_dir)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    let file_name_os = path
        .file_name()
        .ok_or_else(|| FileError::new("WRITE_ERROR", "Missing filename"))?;
    let target = canon_parent.join(file_name_os);

    atomic_write_utf8(&target, content)?;

    let canonical = fs::canonicalize(&target)
        .map(strip_win32_verbatim_prefix)
        .unwrap_or(target);

    let final_parent = canonical.parent().unwrap_or(&canon_parent);
    let _ = app.asset_protocol_scope().allow_directory(final_parent, true);

    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.md")
        .to_string();

    Ok(OpenedDocument {
        path: canonical.to_string_lossy().into_owned(),
        file_name,
        dir_path: final_parent.to_string_lossy().into_owned(),
        content: content.to_string(),
    })
}

pub fn list_library_markdown_files(library_dir: &Path) -> Vec<LibraryEntry> {
    let Ok(rd) = fs::read_dir(library_dir) else {
        return Vec::new();
    };
    let mut items: Vec<LibraryEntry> = Vec::new();
    for entry in rd.flatten() {
        let path = entry.path();
        if !path.is_file() || !is_supported_markdown_path(&path) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("document.md")
            .to_string();
        let canon = fs::canonicalize(&path)
            .map(strip_win32_verbatim_prefix)
            .unwrap_or(path);
        items.push(LibraryEntry {
            path: canon.to_string_lossy().into_owned(),
            name,
            size_bytes: meta.len(),
            modified_ms,
        });
    }
    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    items
}

pub fn delete_library_markdown_file(library_dir: &Path, raw_path: &str) -> Result<(), FileError> {
    let target = canonicalize_existing_markdown(raw_path)?;
    let canon_lib = fs::canonicalize(library_dir)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("DELETE_ERROR", err.to_string()))?;
    if !target.starts_with(&canon_lib) {
        return Err(FileError::new(
            "FORBIDDEN",
            "Only documents inside the Varaq library can be deleted here.",
        ));
    }
    fs::remove_file(&target).map_err(|err| FileError::new("DELETE_ERROR", err.to_string()))
}

pub fn save_html_export(raw_path: &str, html_content: &str) -> Result<String, FileError> {
    let path = PathBuf::from(raw_path.trim());
    if !is_supported_html_path(&path) {
        return Err(FileError::new(
            "UNSUPPORTED_EXTENSION",
            "Only .html and .htm files are supported for HTML export.",
        ));
    }
    let parent_dir = path
        .parent()
        .ok_or_else(|| FileError::new("WRITE_ERROR", "Invalid export path"))?;
    if !parent_dir.exists() {
        fs::create_dir_all(parent_dir)
            .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    }
    let canon_parent = fs::canonicalize(parent_dir)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("WRITE_ERROR", err.to_string()))?;
    let file_name_os = path
        .file_name()
        .ok_or_else(|| FileError::new("WRITE_ERROR", "Missing export filename"))?;
    let target = canon_parent.join(file_name_os);

    atomic_write_utf8(&target, html_content)?;
    let canonical = fs::canonicalize(&target)
        .map(strip_win32_verbatim_prefix)
        .unwrap_or(target);
    Ok(canonical.to_string_lossy().into_owned())
}

pub fn resolve_editor_image_markdown_path(
    doc_path: Option<&str>,
    img_raw_path: &str,
) -> Result<(String, String), FileError> {
    let img_path = PathBuf::from(img_raw_path.trim());
    if !img_path.is_file() || !is_supported_image_path(&img_path) {
        return Err(FileError::new(
            "UNSUPPORTED_EXTENSION",
            "Selected image file is missing or unsupported.",
        ));
    }
    let canon_img = fs::canonicalize(&img_path)
        .map(strip_win32_verbatim_prefix)
        .map_err(|err| FileError::new("READ_ERROR", err.to_string()))?;

    let alt = canon_img
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image")
        .to_string();

    if let Some(dp) = doc_path {
        if let Ok(canon_doc) = fs::canonicalize(dp).map(strip_win32_verbatim_prefix) {
            if let Some(doc_dir) = canon_doc.parent() {
                if let Ok(rel) = canon_img.strip_prefix(doc_dir) {
                    let rel_str = rel.to_string_lossy().replace('\\', "/");
                    return Ok((alt, rel_str));
                }
            }
        }
    }

    Ok((alt, canon_img.to_string_lossy().replace('\\', "/")))
}

pub fn resolve_relative_markdown_path(
    base_file: &str,
    relative_ref: &str,
) -> Result<String, FileError> {
    let base = Path::new(base_file);
    let base_dir = base
        .parent()
        .ok_or_else(|| FileError::new("READ_ERROR", "Invalid base document path"))?;
    let clean_rel = relative_ref
        .split('#')
        .next()
        .unwrap_or(relative_ref)
        .split('?')
        .next()
        .unwrap_or(relative_ref)
        .replace('/', std::path::MAIN_SEPARATOR_STR);

    let candidate = base_dir.join(clean_rel);
    let canonical = canonicalize_existing_markdown(&candidate.to_string_lossy())?;
    Ok(canonical.to_string_lossy().into_owned())
}

pub fn decode_markdown_bytes(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&u16s);
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let u16s: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&u16s);
    }
    let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    String::from_utf8_lossy(slice).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf8_and_utf16_boms() {
        let utf8_bom = [0xEF, 0xBB, 0xBF, b'#', b' ', b'H', b'i'];
        assert_eq!(decode_markdown_bytes(&utf8_bom), "# Hi");

        let sample = "# سلام Varaq";
        let mut le = vec![0xFF, 0xFE];
        for u in sample.encode_utf16() {
            le.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_markdown_bytes(&le), sample);

        let mut be = vec![0xFE, 0xFF];
        for u in sample.encode_utf16() {
            be.extend_from_slice(&u.to_be_bytes());
        }
        assert_eq!(decode_markdown_bytes(&be), sample);
    }

    #[test]
    fn validates_extensions_case_insensitively() {
        assert!(is_supported_markdown_path(Path::new("readme.md")));
        assert!(is_supported_markdown_path(Path::new("NOTES.MARKDOWN")));
        assert!(is_supported_markdown_path(Path::new("guide.Mdown")));
        assert!(is_supported_markdown_path(Path::new("notes.txt")));
        assert!(!is_supported_markdown_path(Path::new("evil.exe")));
        assert!(is_supported_html_path(Path::new("report.HTML")));
        assert!(!is_supported_html_path(Path::new("report.js")));
        assert!(is_supported_image_path(Path::new("photo.WebP")));
        assert!(!is_supported_image_path(Path::new("script.svg")));
    }

    #[test]
    fn sanitizes_mobile_filenames() {
        assert_eq!(sanitize_file_name("گزارش: جدید/۱", "md"), "گزارش جدید۱.md");
        assert_eq!(sanitize_file_name("notes.md", "md"), "notes.md");
        assert_eq!(sanitize_file_name("   ", "md"), "Untitled.md");
    }

    #[test]
    fn atomic_write_and_html_export_roundtrip() {
        let dir = std::env::temp_dir().join(format!("varaq_m_file_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let md_path = dir.join("note.md");
        atomic_write_utf8(&md_path, "# سلام\n").unwrap();
        assert_eq!(fs::read_to_string(&md_path).unwrap(), "# سلام\n");
        atomic_write_utf8(&md_path, "# سلام ۲\n").unwrap();
        assert_eq!(fs::read_to_string(&md_path).unwrap(), "# سلام ۲\n");

        let html_path = dir.join("out.html");
        let saved = save_html_export(&html_path.to_string_lossy(), "<html></html>").unwrap();
        assert!(Path::new(&saved).exists());
        assert!(save_html_export(&dir.join("bad.exe").to_string_lossy(), "x").is_err());

        let _ = fs::remove_dir_all(&dir);
    }
}
