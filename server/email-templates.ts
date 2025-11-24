import { translationService, SupportedLanguage, LANGUAGE_NAMES } from './translation-service';

export interface DetectedChange {
  type: 'new_page' | 'content_change' | 'page_deleted';
  url: string;
  content?: string;
  oldContent?: string;
  severity: 'low' | 'medium' | 'high';
}

interface TemplateData {
  siteName: string;
  siteUrl: string;
  changes: DetectedChange[];
  recipientName?: string;
}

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

function highlightChanges(oldText: string, newText: string): string {
  const oldWords = oldText.split(/\s+/);
  const newWords = newText.split(/\s+/);
  
  const highlighted: string[] = [];
  let i = 0, j = 0;
  
  while (i < oldWords.length || j < newWords.length) {
    if (i >= oldWords.length) {
      highlighted.push(`<span style="background-color: #d4edda; color: #155724; padding: 2px 4px; border-radius: 3px;">${escapeHtml(newWords[j])}</span>`);
      j++;
    } else if (j >= newWords.length) {
      highlighted.push(`<span style="background-color: #f8d7da; color: #721c24; padding: 2px 4px; border-radius: 3px; text-decoration: line-through;">${escapeHtml(oldWords[i])}</span>`);
      i++;
    } else if (oldWords[i] === newWords[j]) {
      highlighted.push(escapeHtml(newWords[j]));
      i++;
      j++;
    } else {
      highlighted.push(`<span style="background-color: #f8d7da; color: #721c24; padding: 2px 4px; border-radius: 3px; text-decoration: line-through;">${escapeHtml(oldWords[i])}</span>`);
      highlighted.push(`<span style="background-color: #d4edda; color: #155724; padding: 2px 4px; border-radius: 3px;">${escapeHtml(newWords[j])}</span>`);
      i++;
      j++;
    }
  }
  
  return highlighted.join(' ');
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
  
  let changeHtml = '';
  
  if (change.type === 'new_page') {
    const translatedUrl = change.url;
    const translatedContent = language === 'en' 
      ? change.content 
      : await translationService.translate(change.content || '', language);
    
    changeHtml = `
      <div style="background-color: #e7f3ff; border-left: 4px solid #2196F3; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <strong style="color: #1976D2;">🆕 ${await translationService.translate('New Page Detected', language)}</strong>
          ${severityBadge}
        </div>
        <div style="margin: 8px 0;">
          <strong>${await translationService.translate('URL', language)}:</strong> 
          <a href="${escapeHtml(translatedUrl)}" style="color: #1976D2; text-decoration: none;">${escapeHtml(translatedUrl)}</a>
        </div>
        ${translatedContent ? `
          <div style="margin-top: 12px; padding: 12px; background-color: white; border-radius: 4px; border: 1px solid #90CAF9;">
            <strong>${await translationService.translate('Content Preview', language)}:</strong>
            <div style="margin-top: 8px; color: #424242; line-height: 1.6;">
              ${escapeHtml(translatedContent.substring(0, 500))}${translatedContent.length > 500 ? '...' : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } else if (change.type === 'content_change') {
    const translatedUrl = change.url;
    const oldContent = change.oldContent || '';
    const newContent = change.content || '';
    
    const highlightedOriginal = highlightChanges(oldContent, newContent);
    
    const translatedOld = await translationService.translate(oldContent, language);
    const translatedNew = await translationService.translate(newContent, language);
    const highlightedTranslation = highlightChanges(translatedOld, translatedNew);
    
    const languageName = await translationService.translate(LANGUAGE_NAMES[language], language);
    
    changeHtml = `
      <div style="background-color: #fff3e0; border-left: 4px solid #FF9800; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <strong style="color: #F57C00;">✏️ ${await translationService.translate('Content Modified', language)}</strong>
          ${severityBadge}
        </div>
        <div style="margin: 8px 0;">
          <strong>${await translationService.translate('URL', language)}:</strong> 
          <a href="${escapeHtml(translatedUrl)}" style="color: #F57C00; text-decoration: none;">${escapeHtml(translatedUrl)}</a>
        </div>
        <div style="margin-top: 12px; padding: 12px; background-color: white; border-radius: 4px; border: 1px solid #FFB74D;">
          <strong style="color: #F57C00;">${await translationService.translate('Original Content', language)}:</strong>
          <div style="margin-top: 8px; color: #424242; line-height: 1.8; direction: rtl;">
            ${highlightedOriginal}
          </div>
        </div>
        <div style="margin-top: 12px; padding: 12px; background-color: white; border-radius: 4px; border: 1px solid #FFB74D;">
          <strong style="color: #F57C00;">${await translationService.translate('Translation', language)} (${languageName}):</strong>
          <div style="margin-top: 8px; color: #424242; line-height: 1.8;">
            ${highlightedTranslation}
          </div>
        </div>
      </div>
    `;
  } else if (change.type === 'page_deleted') {
    const translatedUrl = change.url;
    
    changeHtml = `
      <div style="background-color: #ffebee; border-left: 4px solid #f44336; padding: 16px; margin: 16px 0; border-radius: 4px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <strong style="color: #c62828;">🗑️ ${await translationService.translate('Page Deleted', language)}</strong>
          ${severityBadge}
        </div>
        <div style="margin: 8px 0;">
          <strong>${await translationService.translate('URL', language)}:</strong> 
          <span style="color: #c62828; text-decoration: line-through;">${escapeHtml(translatedUrl)}</span>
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
  
  const changesHtml = await Promise.all(
    data.changes.map(change => generateChangeHtml(change, language))
  );
  
  const footer = await translationService.translate('This is an automated notification from ChangeWatch', language);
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
      <h1 style="margin: 0; font-size: 28px; font-weight: 700;">ChangeWatch</h1>
      <p style="margin: 8px 0 0 0; font-size: 14px; opacity: 0.9;">${await translationService.translate('Website Monitoring Service', language)}</p>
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
