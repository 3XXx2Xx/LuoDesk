import React from "react";

export interface DiffViewerProps {
  unifiedDiff: string;
  filePath?: string;
  maxHeight?: number;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({
  unifiedDiff,
  filePath,
  maxHeight = 280,
}) => {
  const lines = unifiedDiff.split("\n");

  return (
    <div className="diff-frame">
      {filePath && <div className="diff-header">{filePath}</div>}
      <div className="diff-scroll" style={{ maxHeight }}>
        {lines.map((line, index) => {
          let kind = "ctx";
          if (line.startsWith("@@")) {
            kind = "hunk";
          } else if (line.startsWith("+++") || line.startsWith("---")) {
            kind = "meta";
          } else if (line.startsWith("+")) {
            kind = "add";
          } else if (line.startsWith("-")) {
            kind = "del";
          }
          return (
            <div key={`${index}-${line.slice(0, 12)}`} className={`diff-line diff-line-${kind}`}>
              <span className="diff-ln">{index + 1}</span>
              <span className="diff-code">{line || " "}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
