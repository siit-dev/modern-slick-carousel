function dedent(source) {
  const lines = source.replace(/^\s*\n/, "").trimEnd().split("\n");
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return lines.map((line) => line.slice(indent)).join("\n");
}

function codeBlock(source, language, label) {
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", label);
  code.className = "language-" + language;
  code.textContent = dedent(source);
  pre.append(code);
  return pre;
}

// This module runs before the inline demo modules change the slider markup.
for (const script of document.querySelectorAll(".demo script[type='module'][data-demo]")) {
  const demo = script.closest(".demo");
  const title = demo.querySelector("h2").textContent;
  const slider = demo.querySelector("[data-slick]");

  if (slider) {
    const markup = slider.outerHTML;
    // outerHTML omits the opening tag's indentation but retains it on the closing tag.
    const indent = markup.match(/\n([ \t]*)<\/div>$/)?.[1] ?? "";
    script.before(codeBlock(indent + markup, "html", title + " markup"));
  }

  script.before(codeBlock(script.textContent, "js", title + " JavaScript"));
}
