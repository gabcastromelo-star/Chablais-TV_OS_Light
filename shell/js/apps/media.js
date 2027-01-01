// Médias : Musique, Vidéos, Photos et Fichiers réunis dans une seule app à onglets.
// Chaque partie garde son propre code (music.js, videos.js…) : elle reçoit ici un
// contexte qui ressemble à celui d'une app (corps, barre d'onglets, sous-pages).
import { h } from '../core/dom.js';
import { os } from '../core/os.js';
import { tabs } from '../core/ui.js';
import { focus, focused } from '../core/nav.js';
import { t } from '../core/i18n.js';

const PARTS = [['music', t('Musique'), 'music'], ['videos', t('Vidéos'), 'film'], ['photos', t('Photos'), 'image'], ['files', t('Fichiers'), 'folder']];

os.register({
  id: 'media', name: t('Médias'), icon: 'film', order: 2,
  tile: 'linear-gradient(140deg,#ffb070 0%,#ff8a3d 45%,#e2601a 100%)', shadow: 'rgba(236,107,28,.32)',
  create(ctx) {
    const parts = {};
    let cur = null;
    const subbar = h('div.media-subbar.row', { 'data-group': '' });
    const holder = h('div.media-holder');
    ctx.body.append(subbar, holder);
    const tb = tabs(PARTS.map(([id, label, ico]) => ({ id, label, icon: ico })), 'music', (id) => select(id, false));
    ctx.slot.append(tb);

    function make(id) {
      const def = os.app(id);
      const body = h('div.media-part');
      const slot = h('div.row.media-slot', { 'data-group': '' });
      const views = [];
      let sub = '';
      const sctx = {
        def, head: ctx.head, el: ctx.el, body, slot,
        setSub: (t) => { sub = t || ''; if (cur === id) ctx.setSub(sub); },
        hideHead: () => {},
        push(node, { title } = {}) {
          const prev = body.lastElementChild;
          views.push({ node: prev, focus: focused(), scroll: ctx.body.scrollTop, sub });
          prev && prev.classList.add('hidden');
          body.append(node);
          ctx.body.scrollTop = 0;
          if (title != null) sctx.setSub(title);
          requestAnimationFrame(() => { const f = node.querySelector('.f[data-autofocus]') || node.querySelector('.f'); f && focus(f); });
        },
        pop() {
          if (!views.length) return false;
          const v = views.pop();
          body.lastElementChild.remove();
          v.node && v.node.classList.remove('hidden');
          sctx.setSub(v.sub);
          ctx.body.scrollTop = v.scroll;
          if (v.focus && v.focus.isConnected) focus(v.focus);
          return true;
        },
        depth: () => views.length,
        reset() { while (sctx.pop()); },
        launch: (i, a) => os.launch(i, a),
        home: () => os.home(),
        active: () => os.current === 'media' && cur === id,
      };
      const hooks = def.create(sctx) || {};
      parts[id] = { sctx, hooks, body, slot, sub: () => sub };
      return parts[id];
    }

    function select(id, focusFirst, args) {
      if (!os.app(id)) return;
      const p = parts[id] || make(id);
      if (cur && cur !== id) parts[cur]?.hooks.onHide?.();
      cur = id;
      tb.select(id);
      subbar.replaceChildren(p.slot);
      subbar.classList.toggle('hidden', !p.slot.childElementCount);
      holder.replaceChildren(p.body);
      ctx.setSub(p.sub());
      p.hooks.onShow?.(args);
      if (args && Object.keys(args).length) p.hooks.onArgs?.(args);
      if (focusFirst) requestAnimationFrame(() => {
        if (holder.contains(focused())) return;
        const f = p.body.querySelector('.f[data-autofocus]:not(.hidden *)') || p.body.querySelector('.f:not(.hidden *)') || tb.querySelector('.f');
        f && focus(f);
      });
    }

    return {
      onShow: () => { if (!cur) select('music', false); else parts[cur].hooks.onShow?.(); },
      onArgs: (a) => {
        const { tab, ...rest } = a || {};
        if (tab && PARTS.some(([id]) => id === tab)) select(tab, true, rest);
        else if (cur) parts[cur].hooks.onArgs?.(rest);
      },
      onBack: () => (cur ? !!parts[cur].hooks.onBack?.() : false),
      onKey: (a, el) => (cur && parts[cur].hooks.onKey ? parts[cur].hooks.onKey(a, el) : false),
      onHide: () => cur && parts[cur].hooks.onHide?.(),
    };
  },
});
