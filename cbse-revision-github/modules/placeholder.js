// Sections that belong to later phases show a plain placeholder.
export function renderPlaceholder(el, section) {
  el.innerHTML = `
    <header class="page-head"><h1></h1></header>
    <div class="card placeholder">
      <h2>Not available yet</h2>
      <p class="empty">This section has not been built yet.</p>
    </div>`;
  el.querySelector('h1').textContent = section.label;
}
