import { translationService, SupportedLanguage, LANGUAGE_NAMES } from './translation-service';

export interface PageDiff {
  kind: 'added' | 'removed' | 'modified';
  oldText?: string;
  newText?: string;
  context?: string;
}

export interface DetectedChange {
  type: 'new_page' | 'new_paragraph' | 'word_modified' | 'page_deleted' | 'text_deleted' | 'page_modified' | 'page_unavailable';
  url: string;
  title?: string;
  newContent?: string;
  oldContent?: string;
  context?: string;
  diffs?: PageDiff[];
  severity: 'low' | 'medium' | 'high';
}

interface TemplateData {
  siteName: string;
  siteUrl: string;
  changes: DetectedChange[];
  recipientName?: string;
}

const TRANSLATION_CONCURRENCY = 4;

function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

function getSeverityBadge(severity: 'low' | 'medium' | 'high'): string {
  const colors = {
    low: { bg: '#d1ecf1', text: '#0c5460' },
    medium: { bg: '#fff3cd', text: '#856404' },
    high: { bg: '#f8d7da', text: '#721c24' }
  };
  
  const color = colors[severity];
  return `<span style="display: inline-block; padding: 4px 8px; background-color: ${color.bg}; color: ${color.text}; border-radius: 4px; font-size: 12px; font-weight: 600; text-transform: uppercase;">${severity}</span>`;
}

async function generateChangeHtml(change: DetectedChange, language: SupportedLanguage): Promise<string> {
  const severityBadge = getSeverityBadge(change.severity);
  const languageName = LANGUAGE_NAMES[language];
  
  let changeHtml = '';
  
  if (change.type === 'new_page') {
    const translatedTitle = await translationService.translate(change.title || 'New Page', language);
    
    changeHtml = `
      <div style="background-color: #e7f3ff; border-left: 4px solid #2196F3; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #1976D2;">🆕 ${await translationService.translate('New Page Added', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #90CAF9;">
          <div style="margin-bottom: 8px;">
            <strong>${await translationService.translate('Title', language)}:</strong>
            <div style="margin-top: 4px; color: #1976D2; font-size: 16px;">${escapeHtml(change.title || '')}</div>
          </div>
          <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #e0e0e0;">
            <strong>${await translationService.translate('Translation', language)} (${languageName}):</strong>
            <div style="margin-top: 4px; color: #424242;">${escapeHtml(translatedTitle)}</div>
          </div>
          <div style="margin-top: 12px;">
            <strong>${await translationService.translate('Link', language)}:</strong>
            <div style="margin-top: 4px;">
              <a href="${escapeHtml(change.url)}" style="color: #1976D2; text-decoration: none;">${escapeHtml(change.url)}</a>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (change.type === 'page_modified') {
    const translatedTitle = await translationService.translate(change.title || '', language);

    const diffsToRender: PageDiff[] = change.diffs && change.diffs.length > 0
      ? change.diffs
      : (() => {
          const hasOld = change.oldContent && change.oldContent.length > 0;
          const hasNew = change.newContent && change.newContent.length > 0;
          if (hasOld && hasNew) {
            return [{ kind: 'modified', oldText: change.oldContent, newText: change.newContent, context: change.context }];
          } else if (hasNew) {
            return [{ kind: 'added', newText: change.newContent }];
          } else if (hasOld) {
            return [{ kind: 'removed', oldText: change.oldContent }];
          }
          return [];
        })();

    const removedLabel = await translationService.translate('Removed', language);
    const addedLabel = await translationService.translate('Added', language);
    const contentAddedLabel = await translationService.translate('Content Added', language);
    const contentRemovedLabel = await translationService.translate('Content Removed', language);

    const diffBlocks: string[] = [];
    for (const d of diffsToRender) {
      if (d.kind === 'modified') {
        const translatedOld = await translationService.translate(d.oldText || '', language);
        const translatedNew = await translationService.translate(d.newText || '', language);
        diffBlocks.push(`
          <div style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px dashed #FFE0B2;">
            <div style="margin-bottom: 8px;">
              <span style="display: inline-block; padding: 2px 8px; background-color: #ffebee; color: #c62828; border-radius: 3px; font-size: 12px; font-weight: 600;">${removedLabel}</span>
              <div style="margin-top: 6px; padding: 10px; background-color: #ffebee; border-radius: 4px; color: #c62828; text-decoration: line-through; line-height: 1.6; direction: rtl;">
                ${escapeHtml(d.oldText || '')}
              </div>
              <div style="margin-top: 4px; font-size: 12px; color: #888;">(${languageName}: <span style="text-decoration: line-through;">${escapeHtml(translatedOld)}</span>)</div>
            </div>
            <div>
              <span style="display: inline-block; padding: 2px 8px; background-color: #e8f5e9; color: #2E7D32; border-radius: 3px; font-size: 12px; font-weight: 600;">${addedLabel}</span>
              <div style="margin-top: 6px; padding: 10px; background-color: #e8f5e9; border-radius: 4px; color: #1B5E20; line-height: 1.6; direction: rtl;">
                ${escapeHtml(d.newText || '')}
              </div>
              <div style="margin-top: 4px; font-size: 12px; color: #888;">(${languageName}: ${escapeHtml(translatedNew)})</div>
            </div>
          </div>
        `);
      } else if (d.kind === 'added') {
        const translatedNew = await translationService.translate(d.newText || '', language);
        diffBlocks.push(`
          <div style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px dashed #FFE0B2;">
            <span style="display: inline-block; padding: 2px 8px; background-color: #e8f5e9; color: #2E7D32; border-radius: 3px; font-size: 12px; font-weight: 600;">${contentAddedLabel}</span>
            <div style="margin-top: 6px; padding: 10px; background-color: #e8f5e9; border-radius: 4px; color: #1B5E20; line-height: 1.6; direction: rtl;">
              ${escapeHtml(d.newText || '')}
            </div>
            <div style="margin-top: 4px; font-size: 12px; color: #888;">(${languageName}: ${escapeHtml(translatedNew)})</div>
          </div>
        `);
      } else if (d.kind === 'removed') {
        const translatedOld = await translationService.translate(d.oldText || '', language);
        diffBlocks.push(`
          <div style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px dashed #FFE0B2;">
            <span style="display: inline-block; padding: 2px 8px; background-color: #ffebee; color: #c62828; border-radius: 3px; font-size: 12px; font-weight: 600;">${contentRemovedLabel}</span>
            <div style="margin-top: 6px; padding: 10px; background-color: #ffebee; border-radius: 4px; color: #c62828; text-decoration: line-through; line-height: 1.6; direction: rtl;">
              ${escapeHtml(d.oldText || '')}
            </div>
            <div style="margin-top: 4px; font-size: 12px; color: #888;">(${languageName}: <span style="text-decoration: line-through;">${escapeHtml(translatedOld)}</span>)</div>
          </div>
        `);
      }
    }

    const diffHtml = diffBlocks.join('');

    changeHtml = `
      <div style="background-color: #fff3e0; border-left: 4px solid #FF9800; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #F57C00;">✏️ ${await translationService.translate('Page Modified', language)}</strong>
          ${severityBadge}
        </div>
        <div style="margin-bottom: 8px; padding: 8px 12px; background-color: #f5f5f5; border-radius: 4px;">
          <strong>${await translationService.translate('Page', language)}:</strong>
          <span style="color: #333;">${escapeHtml(change.title || '')}</span>
          ${translatedTitle && translatedTitle !== change.title ? `<span style="color: #888; font-size: 13px;"> (${escapeHtml(translatedTitle)})</span>` : ''}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #FFB74D;">
          ${diffHtml}
        </div>
        <div style="margin-top: 8px; font-size: 12px; color: #666;">
          <a href="${escapeHtml(change.url)}" style="color: #F57C00;">${escapeHtml(change.url)}</a>
        </div>
      </div>
    `;
  } else if (change.type === 'new_paragraph') {
    const translatedContent = await translationService.translate(change.newContent || '', language);
    
    changeHtml = `
      <div style="background-color: #e8f5e9; border-left: 4px solid #4CAF50; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #2E7D32;">📝 ${await translationService.translate('New Content Added', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #A5D6A7;">
          <div style="margin-bottom: 8px;">
            <strong>${await translationService.translate('New Text', language)}:</strong>
            <div style="margin-top: 8px; padding: 12px; background-color: #e8f5e9; border-radius: 4px; color: #1B5E20; line-height: 1.6; direction: rtl;">
              ${escapeHtml(change.newContent || '')}
            </div>
          </div>
          <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #e0e0e0;">
            <strong>${await translationService.translate('Translation', language)} (${languageName}):</strong>
            <div style="margin-top: 8px; padding: 12px; background-color: #f5f5f5; border-radius: 4px; color: #424242; line-height: 1.6;">
              ${escapeHtml(translatedContent)}
            </div>
          </div>
        </div>
        <div style="margin-top: 8px; font-size: 12px; color: #666;">
          <a href="${escapeHtml(change.url)}" style="color: #2E7D32;">${escapeHtml(change.url)}</a>
        </div>
      </div>
    `;
  } else if (change.type === 'word_modified') {
    const translatedOld = await translationService.translate(change.oldContent || '', language);
    const translatedNew = await translationService.translate(change.newContent || '', language);
    
    changeHtml = `
      <div style="background-color: #fff3e0; border-left: 4px solid #FF9800; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #F57C00;">✏️ ${await translationService.translate('Content Modified', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #FFB74D;">
          <div style="display: flex; gap: 16px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 200px;">
              <strong style="color: #c62828;">${await translationService.translate('Removed', language)}:</strong>
              <div style="margin-top: 8px; padding: 12px; background-color: #ffebee; border-radius: 4px; color: #c62828; text-decoration: line-through; direction: rtl;">
                ${escapeHtml(change.oldContent || '')}
              </div>
              <div style="margin-top: 4px; font-size: 12px; color: #666;">(${languageName}: <span style="text-decoration: line-through;">${escapeHtml(translatedOld)}</span>)</div>
            </div>
            <div style="flex: 1; min-width: 200px;">
              <strong style="color: #2E7D32;">${await translationService.translate('Added', language)}:</strong>
              <div style="margin-top: 8px; padding: 12px; background-color: #e8f5e9; border-radius: 4px; color: #1B5E20; direction: rtl;">
                ${escapeHtml(change.newContent || '')}
              </div>
              <div style="margin-top: 4px; font-size: 12px; color: #666;">(${languageName}: ${escapeHtml(translatedNew)})</div>
            </div>
          </div>
        </div>
        <div style="margin-top: 8px; font-size: 12px; color: #666;">
          <a href="${escapeHtml(change.url)}" style="color: #F57C00;">${escapeHtml(change.url)}</a>
        </div>
      </div>
    `;
  } else if (change.type === 'page_deleted') {
    const translatedTitle = await translationService.translate(change.title || 'Deleted Page', language);
    
    changeHtml = `
      <div style="background-color: #ffebee; border-left: 4px solid #f44336; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #c62828;">🗑️ ${await translationService.translate('Page Deleted', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #EF9A9A;">
          <div style="margin-bottom: 8px;">
            <strong>${await translationService.translate('Title', language)}:</strong>
            <div style="margin-top: 4px; color: #c62828; text-decoration: line-through; font-size: 16px;">${escapeHtml(change.title || '')}</div>
          </div>
          <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #e0e0e0;">
            <strong>${await translationService.translate('Translation', language)} (${languageName}):</strong>
            <div style="margin-top: 4px; color: #666; text-decoration: line-through;">${escapeHtml(translatedTitle)}</div>
          </div>
          <div style="margin-top: 12px;">
            <strong>${await translationService.translate('URL', language)}:</strong>
            <div style="margin-top: 4px; color: #c62828; text-decoration: line-through;">${escapeHtml(change.url)}</div>
          </div>
        </div>
      </div>
    `;
  } else if (change.type === 'text_deleted') {
    const translatedContent = await translationService.translate(change.oldContent || '', language);
    
    changeHtml = `
      <div style="background-color: #ffebee; border-left: 4px solid #f44336; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #c62828;">🗑️ ${await translationService.translate('Content Deleted', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #EF9A9A;">
          <div style="margin-bottom: 8px;">
            <strong>${await translationService.translate('Deleted Text', language)}:</strong>
            <div style="margin-top: 8px; padding: 12px; background-color: #ffebee; border-radius: 4px; color: #c62828; text-decoration: line-through; line-height: 1.6; direction: rtl;">
              ${escapeHtml(change.oldContent || '')}
            </div>
          </div>
          <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #e0e0e0;">
            <strong>${await translationService.translate('Translation', language)} (${languageName}):</strong>
            <div style="margin-top: 8px; padding: 12px; background-color: #f5f5f5; border-radius: 4px; color: #666; text-decoration: line-through; line-height: 1.6;">
              ${escapeHtml(translatedContent)}
            </div>
          </div>
        </div>
        <div style="margin-top: 8px; font-size: 12px; color: #666;">
          <a href="${escapeHtml(change.url)}" style="color: #c62828;">${escapeHtml(change.url)}</a>
        </div>
      </div>
    `;
  } else if (change.type === 'page_unavailable') {
    const translatedTitle = await translationService.translate(change.title || 'Page Unavailable', language);

    changeHtml = `
      <div style="background-color: #fff8e1; border-left: 4px solid #FFA000; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
          <strong style="color: #F57F17;">⚠️ ${await translationService.translate('Page Unavailable - Requires Attention', language)}</strong>
          ${severityBadge}
        </div>
        <div style="background-color: white; padding: 12px; border-radius: 4px; border: 1px solid #FFD54F;">
          <div style="margin-bottom: 8px;">
            <strong>${await translationService.translate('Title', language)}:</strong>
            <div style="margin-top: 4px; color: #F57F17; font-size: 16px;">${escapeHtml(change.title || '')}</div>
          </div>
          <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #e0e0e0;">
            <strong>${await translationService.translate('Translation', language)} (${languageName}):</strong>
            <div style="margin-top: 4px; color: #666;">${escapeHtml(translatedTitle)}</div>
          </div>
          <div style="margin-top: 12px;">
            <strong>${await translationService.translate('URL', language)}:</strong>
            <div style="margin-top: 4px;">
              <a href="${escapeHtml(change.url)}" style="color: #F57F17;">${escapeHtml(change.url)}</a>
            </div>
          </div>
          <div style="margin-top: 12px; padding: 8px 12px; background-color: #fff8e1; border-radius: 4px; font-size: 13px; color: #795548;">
            ${await translationService.translate('This page failed to load after multiple retries. Please verify its status manually.', language)}
          </div>
        </div>
      </div>
    `;
  }
  
  return changeHtml;
}

export async function generateEmailHtml(data: TemplateData, language: SupportedLanguage): Promise<string> {
  const greeting = data.recipientName 
    ? await translationService.translate(`Hello ${data.recipientName}`, language)
    : await translationService.translate('Hello', language);
  
  const intro = await translationService.translate(
    `We detected ${data.changes.length} change${data.changes.length > 1 ? 's' : ''} on the website you're monitoring`,
    language
  );
  
  // Bounded: unbounded parallel translation calls get rate-limited and silently fall back to the source text.
  const changesHtml: string[] = new Array(data.changes.length);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < data.changes.length) {
      const index = nextIndex++;
      changesHtml[index] = await generateChangeHtml(data.changes[index], language);
    }
  };
  await Promise.all(Array.from({ length: Math.min(TRANSLATION_CONCURRENCY, data.changes.length) }, worker));
  
  const footer = await translationService.translate('This is an automated notification from LinguaLens', language);
  const viewSite = await translationService.translate('View Website', language);
  
  return `
<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${await translationService.translate('Website Changes Detected', language)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5;">
  <div style="max-width: 600px; margin: 0 auto; background-color: white; ${language === 'ar' || language === 'he' ? 'direction: rtl;' : ''}">
    <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 32px 24px; text-align: center;">
      <h1 style="margin: 0; font-size: 28px; font-weight: 700;">LinguaLens</h1>
      <p style="margin: 8px 0 0 0; font-size: 14px; opacity: 0.9;">${await translationService.translate('Multilingual Website Monitoring', language)}</p>
    </div>
    
    <div style="padding: 32px 24px;">
      <p style="font-size: 16px; color: #212121; margin: 0 0 24px 0;">${greeting},</p>
      
      <div style="background-color: #f3f4f6; border-radius: 8px; padding: 16px; margin-bottom: 24px;">
        <p style="margin: 0; font-size: 16px; color: #374151;">
          <strong>${escapeHtml(data.siteName)}</strong>
        </p>
        <p style="margin: 8px 0 0 0; font-size: 14px; color: #6b7280;">${intro}</p>
      </div>
      
      <div style="margin: 24px 0;">
        ${changesHtml.join('')}
      </div>
      
      <div style="text-align: center; margin: 32px 0;">
        <a href="${escapeHtml(data.siteUrl)}" style="display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; padding: 12px 32px; border-radius: 6px; font-weight: 600; font-size: 14px;">${viewSite}</a>
      </div>
      
      <div style="border-top: 1px solid #e5e7eb; padding-top: 24px; margin-top: 32px;">
        <p style="font-size: 12px; color: #9ca3af; text-align: center; margin: 0;">${footer}</p>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();
}

export async function generateEmailSubject(siteName: string, changeCount: number, language: SupportedLanguage): Promise<string> {
  const subject = `${changeCount} change${changeCount > 1 ? 's' : ''} detected on ${siteName}`;
  return translationService.translate(subject, language);
}
