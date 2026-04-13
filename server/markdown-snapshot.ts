interface MarkdownPage {
  url: string;
  title: string;
  description?: string;
  textContent: string;
  links?: Array<{ title: string; url: string }>;
}

export function pageToMarkdown(page: {
  url: string;
  title: string;
  textContent: string;
  description?: string;
  links?: Array<{ title: string; url: string }>;
}): string {
  const lines: string[] = [];

  lines.push(`# ${page.title || page.url}`);
  lines.push('');

  if (page.description) {
    lines.push(page.description);
    lines.push('');
  }

  if (page.textContent) {
    lines.push(page.textContent);
    lines.push('');
  }

  if (page.links && page.links.length > 0) {
    lines.push('## Links');
    lines.push('');
    for (const link of page.links) {
      lines.push(`- [${link.title.replace(/[\[\]]/g, '')}](${link.url})`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function parseMarkdownPage(markdown: string): MarkdownPage {
  const lines = markdown.split('\n');

  let title = '';
  let description = '';
  let url = '';
  const textLines: string[] = [];
  const links: Array<{ title: string; url: string }> = [];

  let inLinks = false;
  let headerParsed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!headerParsed && line.startsWith('# ')) {
      title = line.substring(2).trim();
      headerParsed = true;
      continue;
    }

    if (line === '## Links') {
      inLinks = true;
      continue;
    }

    if (inLinks) {
      const linkMatch = line.match(/^- \[([^\]]*)\]\(([^)]+)\)$/);
      if (linkMatch) {
        links.push({ title: linkMatch[1], url: linkMatch[2] });
      }
      continue;
    }

    if (headerParsed && line.trim()) {
      textLines.push(line);
    }
  }

  const textContent = textLines.join(' ').trim();

  if (textLines.length > 0 && !description) {
    const firstNonEmpty = textLines[0];
    if (firstNonEmpty && textLines.length > 1) {
      description = firstNonEmpty;
    }
  }

  return {
    url,
    title,
    description,
    textContent,
    links: links.length > 0 ? links : undefined,
  };
}
