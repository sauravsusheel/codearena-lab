import React, { useMemo } from 'react';

interface SafeHtmlPreviewProps {
  sourceCode: string;
}

export const SafeHtmlPreview: React.FC<SafeHtmlPreviewProps> = ({ sourceCode }) => {
  // Build clean standalone HTML document from active editor buffer without nesting <html> inside <body>
  const secureHtmlContent = useMemo(() => {
    const raw = String(sourceCode || '').trim();
    const baseStyle = `<style>html, body { background: #ffffff; color: #000000; margin: 0; padding: 12px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }</style>`;
    const errorInterceptor = `
      <script>
        window.onerror = function(msg, url, line) {
          var div = document.createElement('div');
          div.style = 'background: #7f1d1d; color: #fca5a5; padding: 10px; font-family: monospace; font-size: 12px; margin: 10px; border-radius: 6px;';
          div.innerText = 'Runtime Error [Line ' + line + ']: ' + msg;
          if (document.body) document.body.prepend(div);
        };
      </script>
    `;

    if (/<html\b/i.test(raw) || /<body\b/i.test(raw)) {
      if (/<head\b[^>]*>/i.test(raw)) {
        return raw.replace(/<head\b[^>]*>/i, (m) => `${m}\n${baseStyle}\n${errorInterceptor}`);
      }
      if (/<body\b[^>]*>/i.test(raw)) {
        return raw.replace(/<body\b[^>]*>/i, (m) => `<head>${baseStyle}\n${errorInterceptor}</head>\n${m}`);
      }
      return `${baseStyle}\n${errorInterceptor}\n${raw}`;
    }

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    ${baseStyle}
    ${errorInterceptor}
  </head>
  <body>
    ${raw}
  </body>
</html>`;
  }, [sourceCode]);

  return (
    <div className="w-full h-full min-h-[180px] flex-1 flex flex-col bg-white text-black border border-slate-300 rounded-lg overflow-hidden">
      <div className="px-3 py-1.5 bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          Safe Web Preview (Isolated Origin)
        </span>
        <span className="text-slate-500 font-mono text-[10px]">Sandbox: allow-scripts allow-modals</span>
      </div>
      <iframe
        title="UniSphere Web Sandbox"
        srcDoc={secureHtmlContent}
        sandbox="allow-scripts allow-modals"
        style={{ backgroundColor: '#ffffff', color: '#000000' }}
        className="flex-1 w-full h-full min-h-[140px] border-none bg-white text-black"
      />
    </div>
  );
};
