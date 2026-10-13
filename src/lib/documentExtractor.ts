import JSZip from 'jszip';

export interface ExtractedDocument {
  name: string;
  type: string;
  size: number;
  mediaKind: 'pdf' | 'sheet' | 'doc' | 'image' | 'video';
  text?: string;
  dataUrl?: string;
  extractedMeta?: {
    paragraphsCount?: number;
    sheetsCount?: number;
    fileExtension?: string;
  };
}

export async function parseUploadedDocument(file: File): Promise<ExtractedDocument> {
  const name = file.name;
  const size = file.size;
  const ext = name.split('.').pop()?.toLowerCase() || '';

  // 1. PDF -> Base64 Data URL (Gemini native inlineData) + Text Chunks extraction for Claude/OpenRouter/DeepSeek
  if (file.type === 'application/pdf' || ext === 'pdf') {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    
    // Quick binary to base64 conversion
    let binary = '';
    const len = bytes.byteLength;
    const chunkSize = 8192;
    for (let i = 0; i < len; i += chunkSize) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, Math.min(i + chunkSize, len))));
    }
    const dataUrl = `data:application/pdf;base64,${btoa(binary)}`;

    // Extract text streams from PDF objects
    const rawPdfString = new TextDecoder('latin1').decode(bytes);
    const textSegments: string[] = [];

    // Match text within BT ... ET blocks and parentheses strings (text) Tj
    const textMatches = rawPdfString.matchAll(/\(([^()]{2,})\)\s*Tj/g);
    for (const match of textMatches) {
      if (match[1] && match[1].trim().length > 1) {
        textSegments.push(match[1].replace(/\\([()\\])/g, '$1').trim());
      }
    }

    // Match TJ array text
    const tjMatches = rawPdfString.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
    for (const match of tjMatches) {
      const inner = match[1];
      const parts = inner.match(/\(([^()]*)\)/g) || [];
      const assembled = parts.map((p) => p.slice(1, -1).replace(/\\([()\\])/g, '$1')).join('');
      if (assembled.trim().length > 1) {
        textSegments.push(assembled.trim());
      }
    }

    const cleanPdfText = textSegments.join(' ').replace(/\s+/g, ' ').trim();
    const finalPdfText = cleanPdfText.length > 50
      ? `[Document PDF: ${name} (${(size / 1024).toFixed(1)} Ko)]\nContenu extrait :\n${cleanPdfText}`
      : `[Document PDF: ${name} (${(size / 1024).toFixed(1)} Ko) - Prise en charge native Gemini inlineData & vision intégrée]`;

    return {
      name,
      type: 'application/pdf',
      size,
      mediaKind: 'pdf',
      dataUrl,
      text: finalPdfText,
      extractedMeta: {
        fileExtension: 'pdf',
        paragraphsCount: textSegments.length,
      },
    };
  }

  // 2. DOCX (Word) -> Extract paragraphs from word/document.xml via JSZip
  if (ext === 'docx' || file.type.includes('wordprocessingml')) {
    try {
      const zip = await JSZip.loadAsync(file);
      const docXml = await zip.file('word/document.xml')?.async('text');
      if (docXml) {
        // Strip XML tags and retain paragraph line breaks
        const cleanText = docXml
          .replace(/<w:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/\n+/g, '\n')
          .trim();

        return {
          name,
          type: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size,
          mediaKind: 'doc',
          text: cleanText || `[Document Word DOCX: ${name}]`,
          extractedMeta: {
            paragraphsCount: cleanText.split('\n').length,
            fileExtension: 'docx',
          },
        };
      }
    } catch (err) {
      console.warn('DOCX zip extraction failed:', err);
    }
  }

  // 3. XLSX (Excel) -> Extract string table and sheet values via JSZip
  if (ext === 'xlsx' || file.type.includes('spreadsheetml')) {
    try {
      const zip = await JSZip.loadAsync(file);

      // Extract shared strings
      const sharedStringsXml = await zip.file('xl/sharedStrings.xml')?.async('text');
      const sharedStrings: string[] = [];
      if (sharedStringsXml) {
        const matches: string[] = sharedStringsXml.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [];
        matches.forEach((m: string) => {
          sharedStrings.push(m.replace(/<[^>]+>/g, ''));
        });
      }

      // Extract sheets
      let combinedSheetText = '';
      const sheetFiles = Object.keys(zip.files).filter((k) => k.startsWith('xl/worksheets/sheet'));
      
      for (const sheetPath of sheetFiles) {
        const sheetXml = await zip.file(sheetPath)?.async('text');
        if (sheetXml) {
          const rows: string[] = [];
          const rowMatches: string[] = sheetXml.match(/<row[^>]*>([\s\S]*?)<\/row>/g) || [];
          
          rowMatches.forEach((rowXml: string) => {
            const cellValues: string[] = [];
            const cellMatches: string[] = rowXml.match(/<c[^>]*>([\s\S]*?)<\/c>/g) || [];
            
            cellMatches.forEach((cellXml: string) => {
              const isSharedString = cellXml.includes('t="s"');
              const valMatch = cellXml.match(/<v>([\s\S]*?)<\/v>/);
              if (valMatch) {
                const rawVal = valMatch[1];
                if (isSharedString) {
                  const idx = parseInt(rawVal, 10);
                  cellValues.push(sharedStrings[idx] || rawVal);
                } else {
                  cellValues.push(rawVal);
                }
              }
            });

            if (cellValues.length > 0) {
              rows.push(cellValues.join(' | '));
            }
          });

          if (rows.length > 0) {
            combinedSheetText += `--- ${sheetPath.replace('xl/worksheets/', '')} ---\n${rows.join('\n')}\n\n`;
          }
        }
      }

      if (combinedSheetText.trim()) {
        return {
          name,
          type: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          size,
          mediaKind: 'sheet',
          text: combinedSheetText.trim(),
          extractedMeta: {
            sheetsCount: sheetFiles.length,
            fileExtension: 'xlsx',
          },
        };
      }
    } catch (err) {
      console.warn('XLSX zip extraction failed:', err);
    }
  }

  // 4. Standard Text Files (CSV, TSV, HTML, SQL, YAML, SH, JSON, TXT, MD, Code)
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) || '';
      const isSheet = ext === 'csv' || ext === 'tsv';
      const isCode = ['ts', 'tsx', 'js', 'jsx', 'py', 'html', 'css', 'json', 'md', 'txt', 'sql', 'yaml', 'yml', 'sh'].includes(ext);

      resolve({
        name,
        type: file.type || 'text/plain',
        size,
        mediaKind: isSheet ? 'sheet' : isCode ? 'doc' : 'doc',
        text,
        extractedMeta: { fileExtension: ext },
      });
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier texte'));
    reader.readAsText(file);
  });
}
