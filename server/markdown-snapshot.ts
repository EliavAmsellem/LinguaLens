interface MarkdownPage {
  url: string;
  title: string;
  description?: string;
  contentHash?: string;
  textContent: string;
  links?: Array<{ title: string; url: string }>;
}

export function pageToMarkdown(page: {
  url: string;
  title: string;
  textContent: string;
  contentHash?: string;
  description?: string;
  links?: Array<{ title: string; url: string }>;
}): string {
  const lines: string[] = [];

  lines.push('---');
  lines.push(`url: ${page.url}`);
  lines.push(`title: ${(page.title || page.url).replace(/\n/g, ' ')}`);
  if (page.contentHash) {
    lines.push(`hash: ${page.contentHash}`);
  }
  if (page.description) {
    lines.push(`description: ${page.description.replace(/\n/g, ' ')}`);
  }
  lines.push('---');
  lines.push('');

  lines.push(`# ${page.title || page.url}`);
  lines.push('');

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

  let url = '';
  let title = '';
  let description = '';
  let contentHash = '';
  const textLines: string[] = [];
  const links: Array<{ title: string; url: string }> = [];

  let inFrontMatter = false;
  let frontMatterDone = false;
  let inLinks = false;
  let headerParsed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (i === 0 && line.trim() === '---') {
      inFrontMatter = true;
      continue;
    }

    if (inFrontMatter) {
      if (line.trim() === '---') {
        inFrontMatter = false;
        frontMatterDone = true;
        continue;
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx >= 0) {
        const key = line.substring(0, colonIdx).trim();
        const value = line.substring(colonIdx + 1).trim();
        if (key === 'url') url = value;
        else if (key === 'title') title = value;
        else if (key === 'hash') contentHash = value;
        else if (key === 'description') description = value;
      }
      continue;
    }

    if (!headerParsed && line.startsWith('# ')) {
      if (!title) {
        title = line.substring(2).trim();
      }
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

    if ((frontMatterDone || headerParsed) && line.trim()) {
      textLines.push(line);
    }
  }

  const textContent = textLines.join(' ').trim();

  return {
    url,
    title,
    description: description || undefined,
    contentHash: contentHash || undefined,
    textContent,
    links: links.length > 0 ? links : undefined,
  };
}
