"use client";
// Code in the editor that can be tried right where it's written: a web page (HTML) or some Python gets a small switch
// on its box, Code ⇄ Try it. Try it runs it in place (the page in its sealed box; Python with its Run button), Code
// goes back to writing it. Nothing about the code changes either way.
import { useState } from "react";
import CodeBlockBase from "@tiptap/extension-code-block";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { CodeRun, isWebPage } from "../CodeBlock";
import { LivePiece } from "../LivePiece";
import { Icon } from "../Icon";
import "./codetry.css";

function CodeView({ node }: NodeViewProps) {
  const [trying, setTrying] = useState(false);
  const code = node.textContent;
  const web = isWebPage(code);
  const py = !web && /^(python|py)?$/i.test(String(node.attrs.language ?? "")) && code.trim().length > 0;
  const can = web || py;
  const on = trying && can;
  const tab = (yes: boolean, label: React.ReactNode, title: string) => (
    <button type="button" aria-pressed={on === yes} title={title} onMouseDown={(e) => e.preventDefault()} onClick={() => setTrying(yes)}
      className={`press flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium ${on === yes ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>
      {label}
    </button>
  );
  return (
    <NodeViewWrapper className="rich-code" data-trying={on || undefined}>
      {can && (
        <div contentEditable={false} className="rich-code-bar" role="group" aria-label="Write or try this code">
          {tab(false, <><span className="font-mono text-[10.5px]">{"</>"}</span>Code</>, "Write the code")}
          {tab(true, <><Icon name="play" size={10} />Try it</>, web ? "Run this page here, to try it" : "Run this Python here")}
        </div>
      )}
      <pre hidden={on && web}><NodeViewContent<"code"> as="code" /></pre>
      {on && web && <div contentEditable={false} className="rich-code-try"><LivePiece html={code} title="Try it" /></div>}
      {on && py && <div contentEditable={false}><CodeRun code={code} compact /></div>}
    </NodeViewWrapper>
  );
}

/** The editor's code block, with Code ⇄ Try it. */
export const CodeTry = CodeBlockBase.extend({ addNodeView() { return ReactNodeViewRenderer(CodeView); } }).configure({ enableTabIndentation: true, tabSize: 4 });
