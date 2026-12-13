export const byId = id => document.getElementById(id);

export function element(tag, className = "", content = "") {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = content;
    return node;
}

