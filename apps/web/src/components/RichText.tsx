import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[#1C1917]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*")) {
      return (
        <em key={i} className="italic text-stone-600">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[12px] text-twiggy-700"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

export const RichText: React.FC<{ content: string }> = ({ content }) => {
  const blocks = content.split(/\n{2,}/);
  return (
    <div className="space-y-2 text-[14.5px] leading-relaxed text-stone-800">
      {blocks.map((block, bi) => {
        const lines = block.split("\n");
        if (lines.every((l) => l.trim().startsWith("- "))) {
          return (
            <ul key={bi} className="space-y-1 pl-4">
              {lines.map((l, li) => (
                <li key={li} className="list-disc marker:text-twiggy-500">
                  {renderInline(l.trim().slice(2))}
                </li>
              ))}
            </ul>
          );
        }
        if (block.trim().startsWith("> ")) {
          return (
            <div
              key={bi}
              className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-[13px] text-amber-950"
            >
              {renderInline(block.trim().replace(/^>\s*/, ""))}
            </div>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(l)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};
