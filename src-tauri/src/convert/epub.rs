use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::Path;

use crate::convert::html_md::{
    decode_html_bytes, decode_html_entities, find_attr_in_xml_tag, html_to_markdown,
    parse_tag_attrs,
};
use crate::convert::persian::normalize_persian_markdown;
use crate::convert::ConvertOutcome;

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h1), Some(h2)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h1 << 4) | h2);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn norm_zip_join(base_dir: &str, href: &str) -> String {
    let clean = href.split('#').next().unwrap_or(href);
    let clean = clean.split('?').next().unwrap_or(clean).trim();
    let decoded = percent_decode(clean).replace('\\', "/");
    let combined = if base_dir.is_empty() || decoded.starts_with('/') {
        decoded
    } else {
        format!("{base_dir}/{decoded}")
    };
    let mut parts: Vec<&str> = Vec::new();
    for seg in combined.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            parts.pop();
        } else {
            parts.push(seg);
        }
    }
    parts.join("/")
}

fn parent_zip_dir(member: &str) -> &str {
    let norm = member;
    norm.rfind('/').map(|idx| &norm[..idx]).unwrap_or("")
}

fn strip_xml_tags(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut in_tag = false;
    for ch in raw.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let decoded = decode_html_entities(&out);
    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_tag_inner_text(xml: &str, tag_local: &str) -> Option<String> {
    let mut pos = 0;
    while let Some(lt) = xml[pos..].find('<') {
        let start = pos + lt + 1;
        let Some(gt_rel) = xml[start..].find('>') else {
            break;
        };
        let body = xml[start..start + gt_rel].trim();
        let after_open = start + gt_rel + 1;
        pos = after_open;
        if body.starts_with('/') || body.starts_with('!') || body.starts_with('?') || body.ends_with('/') {
            continue;
        }
        let raw_name = body.split_whitespace().next().unwrap_or("");
        let local = raw_name.rsplit(':').next().unwrap_or(raw_name).to_ascii_lowercase();
        if local == tag_local {
            // Find matching closing tag
            let lower_rest = xml[after_open..].to_ascii_lowercase();
            let mut search = 0;
            while let Some(clt) = lower_rest[search..].find("</") {
                let cstart = search + clt + 2;
                let Some(cgt) = lower_rest[cstart..].find('>') else {
                    break;
                };
                let cname = lower_rest[cstart..cstart + cgt].trim();
                let clocal = cname.rsplit(':').next().unwrap_or(cname);
                if clocal == tag_local {
                    let inner = &xml[after_open..after_open + clt];
                    let text = strip_xml_tags(inner);
                    if !text.is_empty() {
                        return Some(text);
                    }
                    break;
                }
                search = cstart + cgt + 1;
            }
        }
    }
    None
}

/// Parses EPUB 2 `toc.ncx` `<navPoint>` hierarchy into a map of
/// `lowercased_zip_member_path -> (heading_level_1_to_3, chapter_title)`.
fn parse_ncx_toc(ncx_xml: &str, ncx_dir: &str) -> HashMap<String, (usize, String)> {
    let mut result: HashMap<String, (usize, String)> = HashMap::new();
    let mut depth: usize = 0;
    let mut label_stack: Vec<Option<String>> = Vec::new();
    let mut pos = 0;

    while let Some(lt) = ncx_xml[pos..].find('<') {
        let start = pos + lt + 1;
        let Some(gt_rel) = ncx_xml[start..].find('>') else {
            break;
        };
        let tag_body = ncx_xml[start..start + gt_rel].trim();
        let after_tag = start + gt_rel + 1;
        pos = after_tag;

        if tag_body.is_empty() || tag_body.starts_with('!') || tag_body.starts_with('?') {
            continue;
        }
        if let Some(closing) = tag_body.strip_prefix('/') {
            let local = closing
                .split_whitespace()
                .next()
                .unwrap_or("")
                .rsplit(':')
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            if local == "navpoint" {
                depth = depth.saturating_sub(1);
                label_stack.pop();
            }
            continue;
        }

        let self_closing = tag_body.ends_with('/');
        let clean_body = tag_body.trim_end_matches('/').trim();
        let mut split_at = clean_body.len();
        for (i, ch) in clean_body.char_indices() {
            if ch.is_whitespace() {
                split_at = i;
                break;
            }
        }
        let local = clean_body[..split_at]
            .rsplit(':')
            .next()
            .unwrap_or(&clean_body[..split_at])
            .to_ascii_lowercase();

        if local == "navpoint" && !self_closing {
            depth += 1;
            label_stack.push(None);
        } else if local == "text" && depth > 0 && !self_closing {
            // Capture text until </text>
            if let Some(end_lt) = ncx_xml[after_tag..].find('<') {
                let raw_txt = &ncx_xml[after_tag..after_tag + end_lt];
                let clean = strip_xml_tags(raw_txt);
                if !clean.is_empty() {
                    if let Some(slot) = label_stack.last_mut() {
                        if slot.is_none() {
                            *slot = Some(clean);
                        }
                    }
                }
            }
        } else if local == "content" && depth > 0 {
            let attrs = parse_tag_attrs(&clean_body[split_at..]);
            if let Some(src) = attrs.get("src") {
                if let Some(Some(label)) = label_stack.last() {
                    let target = norm_zip_join(ncx_dir, src).to_ascii_lowercase();
                    let level = depth.clamp(1, 3);
                    result.entry(target).or_insert_with(|| (level, label.clone()));
                }
            }
        }
    }
    result
}

/// Parses EPUB 3 Navigation Document (`nav.xhtml`) `<nav epub:type="toc">` `<ol><li><a href>` entries.
fn parse_epub3_nav_toc(nav_html: &str, nav_dir: &str) -> HashMap<String, (usize, String)> {
    let mut result: HashMap<String, (usize, String)> = HashMap::new();
    let mut in_toc_nav = false;
    let mut nav_depth: usize = 0;
    let mut ol_depth: usize = 0;
    let mut pos = 0;

    while let Some(lt) = nav_html[pos..].find('<') {
        let start = pos + lt + 1;
        let Some(gt_rel) = nav_html[start..].find('>') else {
            break;
        };
        let tag_body = nav_html[start..start + gt_rel].trim();
        let after_tag = start + gt_rel + 1;
        pos = after_tag;

        if tag_body.is_empty() || tag_body.starts_with('!') || tag_body.starts_with('?') {
            continue;
        }
        if let Some(closing) = tag_body.strip_prefix('/') {
            let local = closing
                .split_whitespace()
                .next()
                .unwrap_or("")
                .rsplit(':')
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            if local == "nav" && in_toc_nav {
                nav_depth = nav_depth.saturating_sub(1);
                if nav_depth == 0 {
                    in_toc_nav = false;
                    ol_depth = 0;
                }
            } else if (local == "ol" || local == "ul") && in_toc_nav {
                ol_depth = ol_depth.saturating_sub(1);
            }
            continue;
        }

        let self_closing = tag_body.ends_with('/');
        let clean_body = tag_body.trim_end_matches('/').trim();
        let mut split_at = clean_body.len();
        for (i, ch) in clean_body.char_indices() {
            if ch.is_whitespace() {
                split_at = i;
                break;
            }
        }
        let local = clean_body[..split_at]
            .rsplit(':')
            .next()
            .unwrap_or(&clean_body[..split_at])
            .to_ascii_lowercase();
        let attrs = parse_tag_attrs(&clean_body[split_at..]);

        if local == "nav" && !self_closing {
            let is_toc = attrs.iter().any(|(k, v)| {
                (k.ends_with("type") || k == "role" || k == "id")
                    && (v.to_ascii_lowercase().contains("toc")
                        || v.to_ascii_lowercase().contains("doc-toc"))
            });
            if in_toc_nav {
                nav_depth += 1;
            } else if is_toc {
                in_toc_nav = true;
                nav_depth = 1;
                ol_depth = 0;
            }
        } else if in_toc_nav && (local == "ol" || local == "ul") && !self_closing {
            ol_depth += 1;
        } else if in_toc_nav && local == "a" && !self_closing {
            if let Some(href) = attrs.get("href") {
                let lower_rest = nav_html[after_tag..].to_ascii_lowercase();
                if let Some(end_a) = lower_rest.find("</a>") {
                    let label = strip_xml_tags(&nav_html[after_tag..after_tag + end_a]);
                    if !label.is_empty() {
                        let target = norm_zip_join(nav_dir, href).to_ascii_lowercase();
                        let level = ol_depth.max(1).clamp(1, 3);
                        result.entry(target).or_insert((level, label));
                    }
                    pos = after_tag + end_a + 4;
                }
            }
        }
    }
    result
}

fn normalize_heading_compare(s: &str) -> String {
    s.trim()
        .trim_start_matches('#')
        .trim()
        .trim_matches('*')
        .trim_matches('_')
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn has_top_markdown_heading(md: &str) -> Option<String> {
    for line in md.lines().filter(|l| !l.trim().is_empty()).take(4) {
        let t = line.trim();
        if t.starts_with('#') {
            let after = t.trim_start_matches('#');
            if after.starts_with(' ') {
                return Some(after.trim().to_string());
            }
        }
    }
    None
}

fn is_generic_html_title(title: &str) -> bool {
    let l = title.trim().to_ascii_lowercase();
    l.is_empty()
        || l.len() > 140
        || matches!(
            l.as_str(),
            "unknown"
                | "untitled"
                | "cover"
                | "title"
                | "titlepage"
                | "title page"
                | "index"
                | "toc"
                | "contents"
                | "table of contents"
                | "calibre"
        )
        || l.ends_with(".xhtml")
        || l.ends_with(".html")
}

fn looks_like_chapter_line(line: &str) -> bool {
    let t = line.trim().trim_matches('*').trim_matches('_').trim();
    if t.is_empty() || t.chars().count() > 85 {
        return false;
    }
    if t.starts_with('#') || t.starts_with('-') || t.starts_with('>') || t.starts_with('|') {
        return false;
    }
    let lower = t.to_ascii_lowercase();
    let starts_chapter_en = lower.starts_with("chapter ")
        || lower.starts_with("part ")
        || lower.starts_with("section ")
        || lower.starts_with("book ")
        || lower.starts_with("lesson ")
        || lower.starts_with("unit ")
        || matches!(
            lower.as_str(),
            "preface"
                | "foreword"
                | "introduction"
                | "prologue"
                | "epilogue"
                | "conclusion"
                | "appendix"
                | "acknowledgments"
                | "acknowledgements"
                | "about the author"
        );
    let starts_chapter_fa = t.starts_with("فصل ")
        || t.starts_with("بخش ")
        || t.starts_with("درس ")
        || t.starts_with("باب ")
        || t.starts_with("مقدمه")
        || t.starts_with("پیشگفتار")
        || t.starts_with("پیش‌گفتار")
        || t.starts_with("سخن ")
        || t.starts_with("دیباچه")
        || t.starts_with("خاتمه")
        || t.starts_with("نتیجه‌گیری")
        || t.starts_with("پیوست");
    starts_chapter_en || starts_chapter_fa
}

/// Ensures every EPUB spine chapter gets a clean Markdown heading (`#`/`##`/`###`)
/// so the left Outline sidebar displays all chapters for tap-to-jump and one-tap copy.
fn ensure_chapter_heading(
    md: String,
    toc_entry: Option<&(usize, String)>,
    html_title: Option<&str>,
) -> String {
    let trimmed = md.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    if let Some((level, toc_label)) = toc_entry {
        let hashes = "#".repeat((*level).clamp(1, 3));
        let norm_toc = normalize_heading_compare(toc_label);

        if let Some(existing_h) = has_top_markdown_heading(trimmed) {
            let norm_h = normalize_heading_compare(&existing_h);
            if norm_h == norm_toc || norm_h.contains(&norm_toc) || norm_toc.contains(&norm_h) {
                return trimmed.to_string();
            }
        }

        // If first non-empty line is already the plain-text chapter title, upgrade it in-place
        let mut lines_iter = trimmed.lines();
        if let Some(first_line) = lines_iter.next() {
            let norm_first = normalize_heading_compare(first_line);
            if !norm_first.is_empty() && norm_first == norm_toc {
                let rest: Vec<&str> = lines_iter.collect();
                let rest_str = rest.join("\n").trim_start_matches('\n').to_string();
                if rest_str.is_empty() {
                    return format!("{hashes} {toc_label}");
                }
                return format!("{hashes} {toc_label}\n\n{rest_str}");
            }
        }

        return format!("{hashes} {toc_label}\n\n{trimmed}");
    }

    // No explicit TOC entry for this spine file: keep existing heading if present
    if has_top_markdown_heading(trimmed).is_some() {
        return trimmed.to_string();
    }

    // Check if the first line looks like a chapter heading (e.g. "فصل اول" or "Chapter 1")
    let mut lines_iter = trimmed.lines();
    if let Some(first_line) = lines_iter.next() {
        if looks_like_chapter_line(first_line) {
            let clean_title = first_line.trim().trim_matches('*').trim_matches('_').trim();
            let rest: Vec<&str> = lines_iter.collect();
            let rest_str = rest.join("\n").trim_start_matches('\n').to_string();
            if rest_str.is_empty() {
                return format!("## {clean_title}");
            }
            return format!("## {clean_title}\n\n{rest_str}");
        }
    }

    // Final fallback: promote a meaningful HTML <title>
    if let Some(title) = html_title {
        if !is_generic_html_title(title) {
            return format!("## {}\n\n{trimmed}", title.trim());
        }
    }

    trimmed.to_string()
}

fn has_content_drm(archive: &mut zip::ZipArchive<fs::File>, map: &HashMap<String, String>) -> bool {
    let Some(enc_name) = map.get("meta-inf/encryption.xml") else {
        return false;
    };
    let Ok(mut f) = archive.by_name(enc_name) else {
        return false;
    };
    let mut buf = Vec::new();
    if f.read_to_end(&mut buf).is_err() {
        return false;
    }
    let lower = decode_html_bytes(&buf).to_ascii_lowercase();
    if !lower.contains("encrypteddata") {
        return false;
    }

    let font_obf_1 = format!("{}{}", "idpf", ".org/2008/embedding");
    let font_obf_2 = format!("{}{}", "adobe", ".com/pdf/enc#rc");

    for chunk in lower.split("encrypteddata").skip(1) {
        let end = chunk.find("</").unwrap_or(chunk.len());
        let seg = &chunk[..end];
        if seg.contains(&font_obf_1) || seg.contains(&font_obf_2) {
            continue;
        }
        if seg.contains(".xhtml")
            || seg.contains(".html")
            || seg.contains(".htm")
            || seg.contains(".xml")
            || seg.contains(".opf")
            || !seg.contains("uri=")
        {
            return true;
        }
    }
    false
}

pub fn convert_epub_to_markdown(epub_path: &Path) -> Result<String, ConvertOutcome> {
    let file = fs::File::open(epub_path).map_err(|e| ConvertOutcome::Error(e.to_string()))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|_| ConvertOutcome::Skip("Invalid EPUB archive".to_string()))?;

    let mut names: Vec<String> = Vec::with_capacity(archive.len());
    let mut map: HashMap<String, String> = HashMap::with_capacity(archive.len());
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if let Ok(name_cow) = entry.name() {
                let n = name_cow.into_owned();
                map.insert(n.replace('\\', "/").to_ascii_lowercase(), n.clone());
                names.push(n);
            }
        }
    }

    if has_content_drm(&mut archive, &map) {
        return Err(ConvertOutcome::Skip("Skipped (DRM-protected)".to_string()));
    }

    let mut opf_member: Option<String> = None;
    if let Some(c_name) = map.get("meta-inf/container.xml").cloned() {
        if let Ok(mut cf) = archive.by_name(&c_name) {
            let mut cbuf = Vec::new();
            if cf.read_to_end(&mut cbuf).is_ok() {
                let cxml = decode_html_bytes(&cbuf);
                for attrs in find_attr_in_xml_tag(&cxml, "rootfile") {
                    if let Some(fp) = attrs.get("full-path") {
                        let key = fp
                            .trim()
                            .replace('\\', "/")
                            .trim_start_matches('/')
                            .to_ascii_lowercase();
                        if let Some(real) = map.get(&key) {
                            opf_member = Some(real.clone());
                            break;
                        }
                    }
                }
            }
        }
    }
    if opf_member.is_none() {
        let mut sorted = names.clone();
        sorted.sort();
        opf_member = sorted
            .into_iter()
            .find(|n| n.to_ascii_lowercase().ends_with(".opf"));
    }

    let mut doc_members: Vec<String> = Vec::new();
    let mut nav_member: Option<String> = None;
    let mut ncx_member: Option<String> = None;
    let mut book_title: Option<String> = None;

    if let Some(opf_name) = opf_member {
        let opf_norm = opf_name.replace('\\', "/");
        let opf_dir = parent_zip_dir(&opf_norm);
        if let Ok(mut of) = archive.by_name(&opf_name) {
            let mut obuf = Vec::new();
            if of.read_to_end(&mut obuf).is_ok() {
                let oxml = decode_html_bytes(&obuf);
                book_title = extract_tag_inner_text(&oxml, "title");

                let mut spine_toc_id: Option<String> = None;
                for attrs in find_attr_in_xml_tag(&oxml, "spine") {
                    if let Some(toc_id) = attrs.get("toc") {
                        spine_toc_id = Some(toc_id.clone());
                        break;
                    }
                }

                let mut manifest: HashMap<String, (String, String, String)> = HashMap::new();
                for attrs in find_attr_in_xml_tag(&oxml, "item") {
                    if let (Some(id), Some(href)) = (attrs.get("id"), attrs.get("href")) {
                        let mtype = attrs
                            .get("media-type")
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default();
                        let props = attrs
                            .get("properties")
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default();
                        let joined = norm_zip_join(opf_dir, href).to_ascii_lowercase();
                        if props.split_whitespace().any(|p| p == "nav") {
                            if let Some(real) = map.get(&joined) {
                                nav_member = Some(real.clone());
                            }
                        }
                        if mtype.contains("dtbncx")
                            || spine_toc_id.as_deref() == Some(id.as_str())
                            || joined.ends_with(".ncx")
                        {
                            if let Some(real) = map.get(&joined) {
                                ncx_member = Some(real.clone());
                            }
                        }
                        manifest.insert(id.clone(), (href.clone(), mtype, props));
                    }
                }

                let mut seen_m: HashSet<String> = HashSet::new();
                for attrs in find_attr_in_xml_tag(&oxml, "itemref") {
                    if let Some(idref) = attrs.get("idref") {
                        if let Some((href, mtype, _)) = manifest.get(idref) {
                            let hlow = href.split('#').next().unwrap_or(href).to_ascii_lowercase();
                            if mtype.contains("html")
                                || hlow.ends_with(".xhtml")
                                || hlow.ends_with(".html")
                                || hlow.ends_with(".htm")
                            {
                                let joined = norm_zip_join(opf_dir, href).to_ascii_lowercase();
                                if let Some(real) = map.get(&joined) {
                                    if seen_m.insert(real.clone()) {
                                        doc_members.push(real.clone());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if ncx_member.is_none() {
        ncx_member = names
            .iter()
            .find(|n| n.to_ascii_lowercase().ends_with(".ncx"))
            .cloned();
    }

    if doc_members.is_empty() {
        let mut sorted = names;
        sorted.sort();
        doc_members = sorted
            .into_iter()
            .filter(|n| {
                let l = n.to_ascii_lowercase();
                l.ends_with(".xhtml") || l.ends_with(".html") || l.ends_with(".htm")
            })
            .collect();
    }

    // Build chapter TOC map from EPUB 3 nav.xhtml first, then fill/fallback with EPUB 2 toc.ncx
    let mut toc_map: HashMap<String, (usize, String)> = HashMap::new();
    if let Some(ref nav_m) = nav_member {
        if let Ok(mut nf) = archive.by_name(nav_m) {
            let mut nbuf = Vec::new();
            if nf.read_to_end(&mut nbuf).is_ok() {
                let nav_norm = nav_m.replace('\\', "/");
                let nav_dir = parent_zip_dir(&nav_norm);
                toc_map.extend(parse_epub3_nav_toc(&decode_html_bytes(&nbuf), nav_dir));
            }
        }
    }
    if let Some(ref ncx_m) = ncx_member {
        if let Ok(mut xf) = archive.by_name(ncx_m) {
            let mut xbuf = Vec::new();
            if xf.read_to_end(&mut xbuf).is_ok() {
                let ncx_norm = ncx_m.replace('\\', "/");
                let ncx_dir = parent_zip_dir(&ncx_norm);
                for (k, v) in parse_ncx_toc(&decode_html_bytes(&xbuf), ncx_dir) {
                    toc_map.entry(k).or_insert(v);
                }
            }
        }
    }

    let book_title_norm = book_title.as_deref().map(normalize_heading_compare);
    let mut sections: Vec<String> = Vec::new();
    let skip_nav_doc = doc_members.len() > 1;

    for member in doc_members {
        if skip_nav_doc && nav_member.as_deref() == Some(member.as_str()) {
            continue;
        }
        if let Ok(mut mf) = archive.by_name(&member) {
            let mut mbuf = Vec::new();
            if mf.read_to_end(&mut mbuf).is_ok() {
                let html = decode_html_bytes(&mbuf);
                let chunk = html_to_markdown(&html);
                if !chunk.is_empty() {
                    let member_key = member.replace('\\', "/").to_ascii_lowercase();
                    let toc_entry = toc_map.get(&member_key);
                    let html_title = extract_tag_inner_text(&html, "title").filter(|t| {
                        book_title_norm.as_deref() != Some(normalize_heading_compare(t).as_str())
                    });
                    let enriched =
                        ensure_chapter_heading(chunk, toc_entry, html_title.as_deref());
                    if !enriched.is_empty() {
                        sections.push(enriched);
                    }
                }
            }
        }
    }

    if sections.is_empty() {
        return Err(ConvertOutcome::Skip(
            "Skipped (No readable text)".to_string(),
        ));
    }
    Ok(normalize_persian_markdown(&sections.join("\n\n---\n\n")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::convert::convert_one_to_disk;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn converts_epub_in_spine_order_and_protects_existing_md() {
        let dir = std::env::temp_dir().join(format!("varaq_epub_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("book.epub");

        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                br#"<package><manifest>
                  <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
                  <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
                </manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/ch1.xhtml", opts).unwrap();
            zw.write_all("<html><body><h1>فصل اول</h1><p>متن نمونه</p></body></html>".as_bytes())
                .unwrap();

            zw.start_file("OEBPS/ch2.xhtml", opts).unwrap();
            zw.write_all(b"<html><body><h2>Chapter 2</h2><p>Second part</p></body></html>")
                .unwrap();

            zw.finish().unwrap();
        }

        let evt1 = convert_one_to_disk(&epub_path, false);
        assert_eq!(evt1.status, "ok");
        assert!(evt1.can_edit);
        let md_path = dir.join("book.md");
        let md_content = fs::read_to_string(&md_path).unwrap();
        assert!(md_content.find("# فصل اول").unwrap() < md_content.find("## Chapter 2").unwrap());

        fs::write(&md_path, "# My Custom Notes").unwrap();
        let evt2 = convert_one_to_disk(&epub_path, false);
        assert_eq!(evt2.status, "exists");
        assert!(evt2.can_edit);
        assert_eq!(fs::read_to_string(&md_path).unwrap(), "# My Custom Notes");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn injects_chapter_headings_from_epub2_ncx_when_xhtml_uses_paragraphs() {
        let dir = std::env::temp_dir().join(format!("varaq_epub_ncx_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("persian_book.epub");

        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                br#"<package><manifest>
                  <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
                  <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
                  <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
                </manifest><spine toc="ncx"><itemref idref="c1"/><itemref idref="c2"/></spine></package>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/toc.ncx", opts).unwrap();
            zw.write_all(
                r#"<ncx><navMap>
                  <navPoint id="np1"><navLabel><text>فصل اول: شروع</text></navLabel><content src="text/ch1.xhtml"/>
                    <navPoint id="np2"><navLabel><text>بخش دوم: ادامه</text></navLabel><content src="text/ch2.xhtml#top"/></navPoint>
                  </navPoint>
                </navMap></ncx>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/text/ch1.xhtml", opts).unwrap();
            zw.write_all("<html><body><p class='ch'>فصل اول: شروع</p><p>پاراگراف اول کتاب.</p></body></html>".as_bytes())
                .unwrap();

            zw.start_file("OEBPS/text/ch2.xhtml", opts).unwrap();
            zw.write_all("<html><body><p>پاراگراف بخش دوم.</p></body></html>".as_bytes())
                .unwrap();

            zw.finish().unwrap();
        }

        let md = convert_epub_to_markdown(&epub_path).unwrap();
        assert!(md.contains("# فصل اول: شروع"), "must promote NCX level-1 chapter heading");
        assert!(md.contains("## بخش دوم: ادامه"), "must inject NCX nested level-2 chapter heading");
        assert_eq!(md.matches("فصل اول: شروع").count(), 1, "must not duplicate promoted heading line");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn injects_chapter_headings_from_epub3_nav_and_skips_toc_page() {
        let dir = std::env::temp_dir().join(format!("varaq_epub3_nav_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("epub3_book.epub");

        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container><rootfiles><rootfile full-path="EPUB/package.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("EPUB/package.opf", opts).unwrap();
            zw.write_all(
                br#"<package><manifest>
                  <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
                  <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
                </manifest><spine><itemref idref="nav"/><itemref idref="c1"/></spine></package>"#,
            )
            .unwrap();

            zw.start_file("EPUB/nav.xhtml", opts).unwrap();
            zw.write_all(
                br#"<html><body><nav epub:type="toc"><ol><li><a href="ch1.xhtml">Chapter One: Foundations</a></li></ol></nav></body></html>"#,
            )
            .unwrap();

            zw.start_file("EPUB/ch1.xhtml", opts).unwrap();
            zw.write_all(b"<html><body><p>Actual chapter body text.</p></body></html>")
                .unwrap();

            zw.finish().unwrap();
        }

        let md = convert_epub_to_markdown(&epub_path).unwrap();
        assert!(md.contains("# Chapter One: Foundations"));
        assert!(md.contains("Actual chapter body text."));
        assert!(!md.contains("[Chapter One: Foundations]"), "nav toc page should be skipped");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_drm_protected_epub() {
        let dir = std::env::temp_dir().join(format!("varaq_drm_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let epub_path = dir.join("locked.epub");
        {
            let f = fs::File::create(&epub_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();
            zw.start_file("META-INF/encryption.xml", opts).unwrap();
            zw.write_all(
                br#"<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><CipherData><CipherReference URI="OEBPS/ch1.xhtml"/></CipherData></EncryptedData></encryption>"#,
            )
            .unwrap();
            zw.finish().unwrap();
        }
        let evt = convert_one_to_disk(&epub_path, true);
        assert_eq!(evt.status, "skip");
        assert!(evt.detail.contains("DRM"));
        let _ = fs::remove_dir_all(&dir);
    }
}
