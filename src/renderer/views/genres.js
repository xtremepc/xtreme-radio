// Scheda Generi: i 40 generi più diffusi su Radio Browser; un clic apre Mondo filtrato.
import { isUnavailable } from './world.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createGenresView(container, { rb, t = (k) => k, lang = 'en', onPick = () => {} } = {}) {
  const root = el('div', 'genres-view');
  let tags = null; // chiesti una volta; un errore permette di riprovare
  const count = new Intl.NumberFormat(lang);

  function message(text, retry) {
    const box = el('div', 'grid-message');
    box.append(document.createTextNode(text));
    if (retry) {
      const button = el('button', 'retry', t('world.retry'));
      button.type = 'button';
      button.addEventListener('click', retry);
      box.append(button);
    }
    root.replaceChildren(box);
  }

  function render() {
    const list = el('ul', 'genres');
    list.setAttribute('aria-label', t('genres.label'));
    for (const { name, count: n } of tags) {
      const button = el('button', 'genre');
      button.type = 'button';
      button.append(el('span', 'genre-name', name[0].toLocaleUpperCase() + name.slice(1)));
      button.append(el('span', 'genre-count', count.format(n)));
      button.setAttribute('aria-label', t('genres.open', { genre: name, count: count.format(n) }));
      button.addEventListener('click', () => onPick(name));
      const item = el('li');
      item.append(button);
      list.append(item);
    }
    root.replaceChildren(el('p', 'section-hint', t('genres.hint')), list);
  }

  async function load() {
    message(t('genres.loading'));
    try {
      tags = (await rb.tags(40)).filter((g) => g.name);
    } catch (err) {
      message(t(isUnavailable(err) ? 'world.unavailable' : 'world.error'), load);
      return;
    }
    render();
  }

  return {
    mount() {
      container.replaceChildren(root);
      if (tags) render();
      else if (!root.hasChildNodes()) load();
    },
  };
}
