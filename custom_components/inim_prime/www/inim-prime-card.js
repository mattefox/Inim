/* INIM Prime cards (combined, zones, partitions, outputs)
 * Served automatically by the inim_prime integration.
 *
 * Design notes (mobile first):
 *  - text is never below 13 px, names are 16 px, touch targets are >= 46 px
 *  - the grids adapt to the available width: `columns` is only the MAXIMUM
 *    number of columns, a phone gets 2 big tiles per row
 *  - state is always written in words, never only expressed by a colour
 */

/* ------------------------------------------------------------------ */
/* Shared helpers and styles                                           */
/* ------------------------------------------------------------------ */

// "Confetto" palette: soft but full-bodied, dark enough for white text
const INIM_CARD_VERSION = "1.1.0";
console.info(`%c INIM-PRIME-CARD %c ${INIM_CARD_VERSION} `, "background:#5d6776;color:#fff", "background:#458f64;color:#fff");

const INIM_PALETTE = `
  --inim-ready: #458f64;
  --inim-notready: #747d8a;
  --inim-armed: #e3ae45;
  --inim-alarm: #cc4f4b;
  --inim-info: #4a78a8;
    --inim-slate: #5d6776;
`;

function inimEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function inimIcon(name, cls) {
  const i = document.createElement("ha-icon");
  i.icon = name;
  if (cls) i.className = cls;
  return i;
}

function inimMoreInfo(el, entityId) {
  el.dispatchEvent(
    new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    })
  );
}

// Make a non-button element behave like a button (keyboard + screen readers)
function inimPressable(el, handler) {
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.addEventListener("click", handler);
  el.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      handler();
    }
  });
}

function inimLoadCollapsed() {
  try {
    return JSON.parse(localStorage.getItem("inim_prime_collapsed") || "{}");
  } catch (e) {
    return {};
  }
}

function inimSaveCollapsed(obj) {
  try {
    localStorage.setItem("inim_prime_collapsed", JSON.stringify(obj));
  } catch (e) {
    /* storage unavailable: the section simply starts open next time */
  }
}

// Standalone cards render inside <ha-card>; when embedded in the combined card
// they render in a plain <div> so there is no card inside a card.
function inimCardShell(cfg) {
  if (!cfg.embedded) return document.createElement("ha-card");
  const d = document.createElement("div");
  d.className = "embedded";
  return d;
}

const INIM_BASE_CSS = `
  :host { display: block; font-size: 16px; ${INIM_PALETTE} }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  ha-card { overflow: hidden; }
  .title {
    padding: 16px 16px 2px;
    font-size: 22px; font-weight: 500; line-height: 1.25;
    color: var(--ha-card-header-color, var(--primary-text-color));
  }
  .empty { padding: 16px; font-size: 15px; color: var(--secondary-text-color); }
  @keyframes inim-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
  .blink { animation: inim-blink 1s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) {
    .blink { animation: none; outline: 3px dashed currentColor; outline-offset: -5px; }
  }
`;

// Tile grid shared by zones and outputs. --cols is the MAXIMUM number of
// columns: the tile never gets narrower than 150px, so a phone shows 2.
const INIM_TILE_CSS =
  INIM_BASE_CSS +
  `
  .grid {
    display: grid; gap: 10px; padding: 12px 16px 16px;
    grid-template-columns: repeat(auto-fill, minmax(
      max(150px, calc((100% - (var(--cols, 8) - 1) * 10px) / var(--cols, 8))), 1fr));
  }
  .tile {
    position: relative; overflow: hidden;
    display: flex; align-items: center; gap: 12px;
    min-height: 62px; padding: 0 14px 0 0;
    border-radius: 12px; border: 1px solid transparent;
    color: #fff; text-align: left; cursor: pointer; user-select: none;
    -webkit-tap-highlight-color: transparent;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.14);
    transition: background-color 0.3s ease, transform 0.1s ease;
  }
  .tile:active { transform: scale(0.98); }
  .tile:focus-visible { outline: 3px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
  .tile .ico { --mdc-icon-size: 26px; flex: 0 0 auto; }
  /* zone number in a fixed box on the left, easy to scan */
  .tile .num {
    align-self: stretch; flex: 0 0 auto; min-width: 52px; padding: 0 6px;
    display: flex; align-items: center; justify-content: center;
    font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums;
    background: rgba(0, 0, 0, 0.16);
  }
  .tile .num:empty { display: none; }
  .tile:not(:has(.num:not(:empty))) { padding-left: 14px; }
  .tile .txt { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; padding: 9px 0; }
  .tile .name {
    font-size: 17px; font-weight: 600; line-height: 1.2;
    overflow-wrap: break-word; word-break: normal;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .tile .st { font-size: 15px; line-height: 1.2; opacity: 0.95; }
  .ready { background: var(--inim-ready); }
  .not_ready { background: var(--inim-notready); }
  .alarm { background: var(--inim-alarm); }
  .alarm_memory { background: var(--inim-alarm); }
  .bypassed, .off {
    background: transparent; color: var(--primary-text-color);
    border-color: var(--divider-color); box-shadow: none;
  }
  /* excluded zone: diagonal grey stripes, so it is not mistaken for "not configured" */
  .bypassed {
    background-color: transparent;
    background-image: repeating-linear-gradient(
      -45deg,
      rgba(127, 135, 148, 0.42) 0,
      rgba(127, 135, 148, 0.42) 2px,
      transparent 2px,
      transparent 9px
    );
  }
  .bypassed .num { background: var(--card-background-color, #fff); border-right: 1px solid var(--divider-color); }
  .bypassed .st { color: var(--secondary-text-color); opacity: 1; }
  .not_configured .num, .unavailable .num, .off .num { background: transparent; }
  .on { background: var(--inim-slate); }
  .not_configured, .unavailable {
    background: transparent; box-shadow: none;
    border: 1px dashed var(--divider-color, #888); color: var(--secondary-text-color);
  }
  /* zones: two groups, "Da controllare" (full tiles) and "Pronte" (compact) */
  .zg { padding: 12px 16px 4px; }
  .zg + .zg { padding-top: 12px; }
  .zg .grid { padding: 0; }
  /* zones to check: one per row on a phone (more per row on a wide screen) */
  .zg.att .grid { gap: 8px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
  .zg.rdy .grid { gap: 8px; }
  .zg:last-of-type { padding-bottom: 16px; }
  .sub {
    display: flex; align-items: baseline; gap: 6px; margin: 0 0 8px;
    font-size: 15px; font-weight: 600; color: var(--secondary-text-color);
  }
  .sub b { font-weight: 600; }
  .sub .cnt::before { content: "· "; }
  .zg.att .sub .cnt { display: none; }
  .znote { padding: 0 16px 16px; font-size: 14px; color: var(--secondary-text-color); }
  .tile.compact { min-height: 46px; padding-right: 10px; border-radius: 10px; gap: 8px; box-shadow: none; }
  .tile.compact .num { min-width: 38px; font-size: 15px; }
  .tile.compact .ico { --mdc-icon-size: 20px; margin-left: 2px; }
  .tile.compact .txt { padding: 4px 0; }
  .tile.compact .name { font-size: 15px; line-height: 1.15; }
  .tile.compact .st { display: none; }
  /* outputs: one row each, with a switch on the right */
  .grid.rows { gap: 8px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
  .tile.orow { min-height: 56px; padding: 0 12px; gap: 12px; box-shadow: none; }
  .tile.orow .txt { flex-direction: row; align-items: center; gap: 10px; padding: 8px 0; }
  .tile.orow .name { flex: 1 1 auto; }
  .tile.orow .st { flex: 0 0 auto; color: var(--secondary-text-color); opacity: 1; }
  .tile.orow.on .st { color: #fff; }
  .tile.orow .ico { color: var(--secondary-text-color); }
  .tile.orow.on .ico { color: #fff; }
  .sw { position: relative; flex: 0 0 auto; width: 46px; height: 28px; border-radius: 14px; background: var(--divider-color, rgba(127,127,127,.3)); }
  .sw::after {
    content: ""; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%;
    background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); transition: left 0.2s ease;
  }
  .tile.orow.on .sw { background: rgba(255, 255, 255, 0.35); }
  .tile.orow.on .sw::after { left: 21px; }
  .tile.orow.unavailable .sw { display: none; }
  .chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; padding: 12px 16px 0; }
  .chip {
    font: inherit; font-size: 14px; font-weight: 500;
    min-height: 42px; padding: 0 12px; border-radius: 21px;
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    border: 1px solid var(--divider-color); background: transparent;
    color: var(--primary-text-color); cursor: pointer;
  }
  .chip .cnt {
    min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
    display: inline-flex; align-items: center; justify-content: center;
    background: rgba(127, 127, 127, 0.22); font-size: 13px; font-weight: 600;
  }
  .chip.sel { background: var(--inim-slate); border-color: var(--inim-slate); color: #fff; }
  .chip.sel .cnt { background: rgba(255, 255, 255, 0.25); }
  .chip.alert .cnt { background: var(--inim-alarm); color: #fff; }
  .legend {
    display: flex; flex-wrap: wrap; gap: 8px 16px; padding: 0 16px 16px;
    font-size: 13px; color: var(--secondary-text-color);
  }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 14px; height: 14px; border-radius: 4px; display: inline-block; border: 1px solid var(--divider-color); }
  .embedded .title { font-size: 18px; font-weight: 600; padding: 14px 16px 0; }
`;

/* ------------------------------------------------------------------ */
/* Confirmation dialog (rendered on document.body so it is never      */
/* clipped or displaced by dashboard layout)                          */
/* ------------------------------------------------------------------ */

const INIM_DIALOG_CSS = `
  * { box-sizing: border-box; }
  .overlay {
    position: fixed; inset: 0; z-index: 9999;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.5);
    font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
  }
  .box {
    width: min(88vw, 340px);
    padding: 12px 14px 14px;
    border-radius: 16px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #212121);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h2 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.25; min-width: 0; }
  .info {
    flex: none; width: 36px; height: 36px; padding: 0; margin: -4px -6px -4px 0; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    border: none; background: transparent; color: var(--secondary-text-color, #727272);
    cursor: pointer;
  }
  .info:hover, .info:focus-visible { background: rgba(127, 127, 127, 0.18); color: var(--primary-text-color, #212121); }
  .lines { margin-top: 6px; }
  .lines p { margin: 0 0 4px; font-size: 14px; line-height: 1.35; }
  .lines p.muted { color: var(--secondary-text-color, #727272); font-size: 13px; }
  .status { margin: 6px 0 0; font-size: 13px; color: var(--secondary-text-color); }
  .status:empty { display: none; }
  .status.err { color: var(--error-color, #db4437); }
  .actions { display: flex; gap: 10px; margin-top: 12px; }
  .actions button {
    flex: 1 1 0; min-height: 44px; padding: 0 10px;
    font: inherit; font-size: 15px; font-weight: 600; cursor: pointer;
    border-radius: 12px; border: 1px solid transparent;
  }
  .actions button:disabled { opacity: 0.5; cursor: default; }
  .busy {
    display: flex; align-items: center; justify-content: center; gap: 10px;
    margin-top: 12px; min-height: 44px; font-size: 15px; font-weight: 600;
    color: var(--primary-text-color, #212121);
  }
  .busy[hidden], .actions[hidden] { display: none; }
  .busy svg { flex: none; animation: inim-flip 1.6s ease-in-out infinite; }
  @keyframes inim-flip {
    0%, 15% { transform: rotate(0deg); }
    85%, 100% { transform: rotate(180deg); }
  }
  @media (prefers-reduced-motion: reduce) { .busy svg { animation: none; } }
  .cancel { background: transparent; color: var(--primary-text-color); border-color: var(--divider-color, #ccc) !important; }
  .confirm { background: #5d6776; color: #fff; }
  .confirm.danger { background: #cc4f4b; color: #fff; }
`;

// mdi:information-outline
const INIM_INFO_PATH =
  "M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z";

function inimInfoIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", INIM_INFO_PATH);
  path.setAttribute("fill", "currentColor");
  svg.appendChild(path);
  return svg;
}

function inimDialog({
  title,
  lines = [],
  confirmLabel,
  cancelLabel = "Annulla",
  detailsLabel,
  onDetails,
  onConfirm,
  danger = false,
}) {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = INIM_DIALOG_CSS;

  const overlay = inimEl("div", "overlay");
  const box = inimEl("div", "box");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");

  const head = inimEl("div", "head");
  head.appendChild(inimEl("h2", null, title));
  box.appendChild(head);

  const body = inimEl("div", "lines");
  lines.forEach((l, i) => {
    body.appendChild(inimEl("p", i > 0 && l.length > 40 ? "muted" : "", l));
  });
  box.appendChild(body);

  const status = inimEl("div", "status");
  box.appendChild(status);

  const busy = inimEl("div", "busy");
  busy.hidden = true;
  busy.setAttribute("role", "status");
  {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "28");
    svg.setAttribute("height", "28");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M6,2H18V8H18V8L14,12L18,16V16H18V22H6V16H6V16L10,12L6,8V8H6V2M16,16.5L12,12.5L8,16.5V20H16V16.5M12,11.5L16,7.5V4H8V7.5L12,11.5M10,6H14V6.75L12,8.75L10,6.75V6Z");
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    busy.append(svg, inimEl("span", null, "Esecuzione in corso…"));
  }
  const actions = inimEl("div", "actions");
  const cancel = inimEl("button", "cancel", cancelLabel);
  const confirm = inimEl("button", "confirm" + (danger ? " danger" : ""), confirmLabel);
  actions.append(cancel, confirm);
  box.append(actions, busy);

  // Info icon (top right, like Home Assistant): opens the entity details
  if (onDetails) {
    const info = inimEl("button", "info");
    info.setAttribute("aria-label", detailsLabel || "Dettagli");
    info.title = detailsLabel || "Dettagli";
    info.appendChild(inimInfoIcon());
    info.addEventListener("click", () => {
      close();
      onDetails();
    });
    head.appendChild(info);
  }
  overlay.appendChild(box);
  root.append(style, overlay);

  const onKey = (ev) => {
    if (ev.key === "Escape") close();
  };
  function close() {
    document.removeEventListener("keydown", onKey, true);
    host.remove();
  }

  cancel.addEventListener("click", close);
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay) close();
  });
  confirm.addEventListener("click", async () => {
    confirm.disabled = cancel.disabled = true;
    status.className = "status";
    status.textContent = "";
    actions.hidden = true;
    busy.hidden = false;
    try {
      await onConfirm();
      close();
    } catch (err) {
      actions.hidden = false;
      busy.hidden = true;
      status.className = "status err";
      status.textContent = `Errore: ${err?.message || err?.body?.message || err}`;
      confirm.disabled = cancel.disabled = false;
    }
  });

  document.addEventListener("keydown", onKey, true);
  document.body.appendChild(host);
  cancel.focus(); // default focus on the safe choice
}

/* ------------------------------------------------------------------ */
/* Zones card                                                          */
/* ------------------------------------------------------------------ */

// Zone sensor types (assigned in the integration options) -> MDI icons.
// `open` is used while the zone is open / in alarm, when there is a variant.
const INIM_ZONE_TYPES = {
  volumetrico: { icon: "mdi:motion-sensor", label: "Volumetrico" },
  finestra: { icon: "mdi:window-closed-variant", open: "mdi:window-open-variant", label: "Finestra" },
  porta: { icon: "mdi:door-closed", open: "mdi:door-open", label: "Porta" },
  garage: { icon: "mdi:garage", open: "mdi:garage-open", label: "Garage" },
  esterno: { icon: "mdi:radar", label: "Esterno" },
  fumo: { icon: "mdi:smoke-detector-variant", label: "Fumo" },
  gas: { icon: "mdi:gas-cylinder", label: "Gas" },
  allagamento: { icon: "mdi:water-alert", label: "Allagamento" },
  vibrazione: { icon: "mdi:vibrate", label: "Vibrazione" },
  panico: { icon: "mdi:alert-octagon", label: "Panico" },
  tecnico: { icon: "mdi:wrench", label: "Tecnico" },
};
const INIM_OPEN_STATES = ["not_ready", "alarm", "tamper"];

const INIM_ZONE_STATES = {
  ready: { cls: "ready", label: "Pronta" },
  not_ready: { cls: "not_ready", label: "Non pronta" },
  bypassed: { cls: "bypassed", label: "Esclusa" },
  alarm: { cls: "alarm", label: "Allarme" },
  tamper: { cls: "alarm", label: "Manomissione" },
  alarm_memory: { cls: "alarm_memory", label: "Memoria allarme" },
  tamper_memory: { cls: "alarm_memory", label: "Memoria manomissione" },
  not_configured: { cls: "not_configured", label: "Non configurata" },
  unavailable: { cls: "unavailable", label: "Non disponibile" },
  unknown: { cls: "unavailable", label: "Sconosciuta" },
};

class InimPrimeZonesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tiles = new Map();
    this._signature = "";
    this._orderSig = "";
  }

  static getConfigElement() {
    return document.createElement("inim-prime-zones-card-editor");
  }

  static getStubConfig() {
    return {
      title: "Zone",
      columns: 6,
      show_name: true,
      show_state: true,
      show_legend: false,
      commands: true,
    };
  }

  setConfig(config) {
    this._config = {
      columns: 6,
      show_name: true,
      show_state: true,
      show_legend: false,
      commands: true,
      show_icons: true,
      ...config,
    };
    this._signature = "";
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) this._update();
  }

  getCardSize() {
    const n = this._tiles.size || 12;
    return 2 + Math.ceil(n / 2) * 1.2;
  }

  _entityIds() {
    const cfg = this._config;
    if (cfg.entities && cfg.entities.length) {
      return cfg.entities.map((e) => (typeof e === "string" ? e : e.entity));
    }
    const found = [];
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (id.startsWith("sensor.") && st.attributes?.inim_type === "zone") {
        const a = st.attributes;
        found.push([id, (a.kind === "d" ? 10000 : 0) + (a.number || 0)]);
      }
    }
    return found.sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }

  _zoneName(id) {
    const a = this._hass.states[id]?.attributes || {};
    return a.zone_name || (a.friendly_name || id).replace(/^INIM Prime\s+/i, "");
  }

  // Counters used by the combined card header
  summary() {
    if (!this._hass) return null;
    const s = { total: 0, ready: 0, attention: 0, notConfigured: 0, notReady: 0, bypassed: 0, alarm: 0, memory: 0, alarmNames: [], memNames: [] };
    for (const id of this._entityIds()) {
      const st = this._hass.states[id]?.state;
      if (!st || st === "unavailable") continue;
      if (st === "not_configured") {
        s.notConfigured++;
        continue;
      }
      s.total++;
      if (st === "ready") s.ready++;
      else s.attention++;
      if (st === "not_ready") s.notReady++;
      else if (st === "bypassed") s.bypassed++;
      else if (st === "alarm" || st === "tamper") {
        s.alarm++;
        s.alarmNames.push(this._zoneName(id));
      } else if (st === "alarm_memory" || st === "tamper_memory") {
        s.memory++;
        s.memNames.push(this._zoneName(id));
      }
    }
    return s;
  }

  _findBypassSwitch(label) {
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (
        id.startsWith("switch.") &&
        st.attributes?.inim_type === "zone_bypass" &&
        st.attributes.label === label
      ) {
        return id;
      }
    }
    return null;
  }

  _onTileClick(id) {
    const st = this._hass.states[id];
    const a = st?.attributes || {};
    if (this._config.commands === false) return inimMoreInfo(this, id);

    const sw = this._findBypassSwitch(a.label);
    if (!sw) return inimMoreInfo(this, id);

    const bypassed = this._hass.states[sw]?.state === "on";
    const meta = INIM_ZONE_STATES[st?.state] || INIM_ZONE_STATES.unknown;

    inimDialog({
      title: bypassed ? `Reinserire la zona ${a.label}?` : `Escludere la zona ${a.label}?`,
      lines: [
        this._zoneName(id),
        `Stato attuale: ${meta.label}`,
        bypassed
          ? "La zona tornerà a essere controllata dalla centrale."
          : "La zona verrà esclusa (bypass) e non genererà allarmi finché non viene reinserita.",
      ],
      confirmLabel: bypassed ? "Reinserisci" : "Escludi zona",
      danger: !bypassed,
      detailsLabel: "Dettagli",
      onDetails: () => inimMoreInfo(this, id),
      onConfirm: () =>
        this._hass.callService("switch", bypassed ? "turn_off" : "turn_on", {
          entity_id: sw,
        }),
    });
  }

  _group(label, cls) {
    const wrap = inimEl("div", `zg ${cls}`);
    const sub = inimEl("div", "sub");
    const cnt = inimEl("span", "cnt");
    sub.append(inimEl("b", null, label), cnt);
    const grid = inimEl("div", "grid");
    const maxCols = Number(this._config.columns);
    if (maxCols > 0) grid.style.setProperty("--cols", String(maxCols));
    wrap.append(sub, grid);
    return { wrap, cnt, grid };
  }

  _build(ids) {
    const root = this.shadowRoot;
    root.innerHTML = "";
    this._tiles.clear();
    this._orderSig = "";

    const style = inimEl("style");
    style.textContent = INIM_TILE_CSS;
    root.appendChild(style);

    const card = inimCardShell(this._config);
    if (this._config.title) card.appendChild(inimEl("div", "title", this._config.title));

    if (!ids.length) {
      card.appendChild(
        inimEl(
          "div",
          "empty",
          "Nessuna zona trovata. Abilita le zone dalle opzioni dell'integrazione INIM Prime oppure elencale nella card."
        )
      );
      root.appendChild(card);
      return;
    }

    // tiles live in one of two groups, chosen by the zone state on every update
    this._att = this._group("Da controllare", "att");
    this._rdy = this._group("Pronte", "rdy");
    this._note = inimEl("div", "znote");
    card.append(this._att.wrap, this._rdy.wrap, this._note);

    for (const id of ids) {
      const tile = inimEl("div", "tile unavailable");
      inimPressable(tile, () => this._onTileClick(id));
      const num = inimEl("span", "num");
      const ico = inimIcon("");
      ico.classList.add("ico");
      ico.style.display = "none";
      const txt = inimEl("div", "txt");
      const nameText = inimEl("div", "name");
      const st = inimEl("div", "st");
      txt.append(nameText, st);
      tile.append(num, ico, txt);
      this._tiles.set(id, { tile, num, ico, nameText, st });
    }

    if (this._config.show_legend) {
      const legend = inimEl("div", "legend");
      for (const [cls, label] of [
        ["ready", "Pronta"],
        ["not_ready", "Non pronta"],
        ["bypassed", "Esclusa"],
        ["alarm", "Allarme"],
        ["alarm_memory", "Memoria allarme"],
      ]) {
        const sp = inimEl("span");
        const i = inimEl("i", cls === "alarm_memory" ? `${cls} blink` : cls);
        sp.append(i, document.createTextNode(label));
        legend.appendChild(sp);
      }
      card.appendChild(legend);
    }
    root.appendChild(card);
  }

  _update() {
    if (!this._hass || !this._config) return;
    const ids = this._entityIds();
    const sig = ids.join("|") + `|${this._config.columns}|${this._config.show_legend}`;
    if (sig !== this._signature) {
      this._signature = sig;
      this._build(ids);
    }
    if (!this._att) return; // "no zones" message

    // most urgent first inside "Da controllare"
    const RANK = { alarm: 0, tamper: 0, alarm_memory: 1, tamper_memory: 1, not_ready: 2, unavailable: 3, unknown: 3, bypassed: 4 };
    const att = [];
    const rdy = [];
    let hidden = 0;
    let index = 0;
    for (const [id, els] of this._tiles) {
      const st = this._hass.states[id];
      const stateKey = st ? st.state : "unavailable";
      const meta = INIM_ZONE_STATES[stateKey] || INIM_ZONE_STATES.unknown;
      const a = st?.attributes || {};
      const order = index++;
      const isReady = stateKey === "ready";
      els.tile.className = `tile ${meta.cls}${meta.cls === "alarm_memory" ? " blink" : ""}${isReady ? " compact" : ""}`;

      const ztype = INIM_ZONE_TYPES[a.zone_type];
      if (ztype && this._config.show_icons !== false) {
        const isOpen = ztype.open && INIM_OPEN_STATES.includes(stateKey);
        els.ico.icon = isOpen ? ztype.open : ztype.icon;
        els.ico.style.display = "";
      } else {
        els.ico.style.display = "none";
      }
      // zone number in its own box; name on the first line, state on the second
      const showName = this._config.show_name !== false;
      els.num.textContent = String(a.label ?? a.number ?? "");
      els.nameText.textContent = showName ? this._zoneName(id) : "";
      els.nameText.hidden = !showName;
      const showState = this._config.show_state !== false;
      els.st.textContent = showState ? meta.label : "";
      els.st.hidden = !showState;
      els.tile.title = `${this._zoneName(id)}${ztype ? ` (${ztype.label})` : ""}: ${meta.label}`;
      els.tile.setAttribute("aria-label", els.tile.title);

      if (stateKey === "not_configured") {
        hidden++;
        els.tile.remove();
      } else if (isReady) {
        rdy.push([order, id]);
      } else {
        att.push([order, id, RANK[stateKey] ?? 3]);
      }
    }
    att.sort((x, y) => x[2] - y[2] || x[0] - y[0]);

    // re-attach only when membership or order changed (keeps blinking smooth)
    const osig = att.map((x) => x[1]).join(",") + "||" + rdy.map((x) => x[1]).join(",");
    if (osig !== this._orderSig) {
      this._orderSig = osig;
      this._att.grid.replaceChildren(...att.map((x) => this._tiles.get(x[1]).tile));
      this._rdy.grid.replaceChildren(...rdy.map((x) => this._tiles.get(x[1]).tile));
    }
    this._att.wrap.hidden = !att.length;
    this._rdy.wrap.hidden = !rdy.length;
    this._att.cnt.textContent = String(att.length);
    this._rdy.cnt.textContent = String(rdy.length);
    this._note.hidden = !hidden;
    this._note.textContent = hidden
      ? hidden === 1
        ? "1 zona non configurata (nascosta)"
        : `${hidden} zone non configurate (nascoste)`
      : "";
  }
}

/* ------------------------------------------------------------------ */
/* Partitions card                                                     */
/* ------------------------------------------------------------------ */

// The pill shows the arming MODE; an alarm in progress is a separate banner.
const INIM_PARTITION_MODES = {
  disarmed: { cls: "disarmed", label: "Disinserito" },
  away: { cls: "armed", label: "Inserito totale" },
  stay: { cls: "armed", label: "Inserito perimetrale" },
  instant: { cls: "armed", label: "Inserito perimetrale istantaneo" },
  unavailable: { cls: "unavailable", label: "Non disponibile" },
  unknown: { cls: "unavailable", label: "Sconosciuto" },
};

const INIM_PARTITION_ACTIONS = [
  { key: "away", icon: "mdi:shield-lock", label: "Totale", short: "Totale", service: "alarm_arm_away", verb: "inserire in modalità TOTALE" },
  { key: "stay", icon: "mdi:shield-home", label: "Perimetrale", short: "Perimetrale", service: "alarm_arm_home", verb: "inserire in modalità PERIMETRALE" },
  { key: "instant", icon: "mdi:shield-moon", label: "Perimetrale Istantaneo", short: "Istantaneo", service: "alarm_arm_night", verb: "inserire in modalità PERIMETRALE ISTANTANEO" },
  { key: "disarmed", icon: "mdi:shield-off", label: "Disinserisci", short: "Disinserisci", service: "alarm_disarm", verb: "DISINSERIRE", danger: true },
];

const INIM_PARTITION_STYLE =
  INIM_BASE_CSS +
  `
  .list { display: flex; flex-direction: column; gap: 12px; padding: 12px 16px 16px; }
  /* coloured band on the left: green disarmed, amber armed, red alarm */
  .part {
    display: flex; flex-direction: column; gap: 10px; padding: 12px;
    border: 1px solid var(--divider-color); border-left: 6px solid var(--inim-ready); border-radius: 14px;
  }
  .part.armed { border-left-color: var(--inim-armed); }
  .part.unavailable { border-left-color: var(--divider-color); }
  .part.alarm { border-color: var(--inim-alarm); border-left-color: var(--inim-alarm); }
  .phead { display: flex; align-items: baseline; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; }
  .pname { font-size: 20px; font-weight: 600; line-height: 1.2; min-width: 0; cursor: pointer; }
  .pstate { font-size: 16px; font-weight: 600; line-height: 1.2; text-align: right; }
  .pstate.disarmed { color: var(--inim-ready); }
  /* amber text darkened on light themes, lightened on dark ones, so it stays readable */
  .pstate.armed { color: color-mix(in srgb, var(--inim-armed) 72%, var(--primary-text-color)); }
  .pstate.unavailable { color: var(--secondary-text-color); font-weight: 500; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; }
  .tags:empty { display: none; }
  .tag {
    display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px;
    border-radius: 999px; font-size: 14px; font-weight: 700; line-height: 1.3;
    background: var(--inim-alarm); color: #fff; --mdc-icon-size: 17px;
  }
  .tag.memory { background: transparent; color: var(--inim-alarm); border: 1.5px solid var(--inim-alarm); }
  .tag.info { background: transparent; color: var(--secondary-text-color); border: 1px solid var(--divider-color); font-weight: 500; }
  .modes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .modes button {
    font: inherit; font-size: 16px; font-weight: 500; min-height: 50px; padding: 0 12px;
    border-radius: 12px; cursor: pointer; text-align: left;
    display: flex; align-items: center; gap: 10px; --mdc-icon-size: 24px;
    border: 1px solid var(--divider-color); background: transparent; color: var(--primary-text-color);
    -webkit-tap-highlight-color: transparent;
  }
  .modes button ha-icon { flex: 0 0 auto; color: var(--secondary-text-color); }
  .modes button span { min-width: 0; overflow-wrap: anywhere; line-height: 1.15; }
  .modes button:focus-visible, .reset:focus-visible { outline: 3px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
  .modes button:active:not(:disabled), .reset:active { transform: scale(0.98); }
  .modes button.active { background: var(--inim-slate); border-color: var(--inim-slate); color: #fff; font-weight: 600; }
  .modes button.active ha-icon { color: #fff; }
  .modes button:disabled { opacity: 0.5; cursor: default; }
  .reset {
    font: inherit; font-size: 16px; font-weight: 600; min-height: 48px; width: 100%;
    display: flex; align-items: center; justify-content: center; gap: 8px; --mdc-icon-size: 22px;
    border-radius: 12px; border: 1.5px solid var(--inim-alarm); background: transparent; color: var(--inim-alarm);
    cursor: pointer; -webkit-tap-highlight-color: transparent;
  }
  .reset[hidden] { display: none; }
`;

class InimPrimePartitionsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._rows = new Map();
    this._signature = "";
  }

  static getConfigElement() {
    return document.createElement("inim-prime-partitions-card-editor");
  }

  static getStubConfig() {
    return { title: "Settori", show_reset: true };
  }

  setConfig(config) {
    this._config = { show_reset: true, ...config };
    this._signature = "";
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) this._update();
  }

  getCardSize() {
    return 1 + 4 * (this._rows.size || 2);
  }

  _entityIds() {
    const cfg = this._config;
    if (cfg.entities && cfg.entities.length) {
      return cfg.entities.map((e) => (typeof e === "string" ? e : e.entity));
    }
    const found = [];
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (id.startsWith("alarm_control_panel.") && st.attributes?.inim_type === "partition") {
        found.push([id, st.attributes.number || 0]);
      }
    }
    return found.sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }

  _findResetButton(number) {
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (
        id.startsWith("button.") &&
        st.attributes?.inim_type === "partition_reset" &&
        st.attributes.number === number
      ) {
        return id;
      }
    }
    return null;
  }

  _partitionName(id) {
    const a = this._hass.states[id]?.attributes || {};
    // entity name is "<partition> comando"; strip the device prefix and suffix
    const n = (a.friendly_name || id).replace(/^INIM Prime\s+/i, "").replace(/\s+comando$/i, "");
    return n || `Settore ${a.number ?? ""}`;
  }

  // Counters used by the combined card header
  summary() {
    if (!this._hass) return null;
    const s = { total: 0, armed: 0, alarmNames: [], memNames: [] };
    for (const id of this._entityIds()) {
      const st = this._hass.states[id];
      if (!st || st.state === "unavailable") continue;
      const a = st.attributes || {};
      s.total++;
      if (a.mode && a.mode !== "disarmed") s.armed++;
      if (a.alarm) s.alarmNames.push(this._partitionName(id));
      else if (a.alarm_memory || a.tamper_memory) s.memNames.push(this._partitionName(id));
    }
    return s;
  }

  // one row per partition (name, state) for the hero of the combined card
  describeAll() {
    if (!this._hass) return [];
    const out = [];
    for (const id of this._entityIds()) {
      const st = this._hass.states[id];
      if (!st || st.state === "unavailable") continue;
      const a = st.attributes || {};
      const meta = INIM_PARTITION_MODES[a.mode] || INIM_PARTITION_MODES.unknown;
      out.push({ name: this._partitionName(id), label: meta.label, cls: a.alarm ? "alarm" : meta.cls });
    }
    return out;
  }

  _describe(id) {
    const st = this._hass.states[id];
    if (!st || st.state === "unavailable") return INIM_PARTITION_MODES.unavailable.label;
    const a = st.attributes || {};
    const meta = INIM_PARTITION_MODES[a.mode] || INIM_PARTITION_MODES.unknown;
    return (
      meta.label +
      (a.alarm ? " — ALLARME IN CORSO" : "") +
      (a.alarm_memory ? " — memoria allarme" : "")
    );
  }

  _confirmAction(id, action) {
    const name = this._partitionName(id);
    inimDialog({
      title: `${action.label}: ${name}`,
      lines: [`Vuoi ${action.verb} il settore «${name}»?`, `Stato attuale: ${this._describe(id)}`],
      confirmLabel: action.label,
      danger: !!action.danger,
      detailsLabel: "Dettagli",
      onDetails: () => inimMoreInfo(this, id),
      onConfirm: () =>
        this._hass.callService("alarm_control_panel", action.service, { entity_id: id }),
    });
  }

  _confirmReset(id) {
    const name = this._partitionName(id);
    const number = this._hass.states[id]?.attributes?.number;
    inimDialog({
      title: `Reset: ${name}`,
      lines: [
        `Vuoi eseguire il RESET del settore «${name}»?`,
        "Il reset cancella le memorie di allarme e manomissione del settore.",
      ],
      confirmLabel: "Esegui reset",
      danger: true,
      detailsLabel: "Dettagli",
      onDetails: () => inimMoreInfo(this, id),
      onConfirm: async () => {
        const btn = this._findResetButton(number);
        if (!btn) throw new Error("Pulsante di reset non disponibile per questo settore");
        await this._hass.callService("button", "press", { entity_id: btn });
      },
    });
  }

  _build(ids) {
    const root = this.shadowRoot;
    root.innerHTML = "";
    this._rows.clear();

    const style = inimEl("style");
    style.textContent = INIM_PARTITION_STYLE;
    root.appendChild(style);

    const card = inimCardShell(this._config);
    if (this._config.title) card.appendChild(inimEl("div", "title", this._config.title));

    if (!ids.length) {
      card.appendChild(
        inimEl(
          "div",
          "empty",
          "Nessun settore trovato. Abilita i settori (e i comandi) dalle opzioni dell'integrazione INIM Prime."
        )
      );
      root.appendChild(card);
      return;
    }

    const list = inimEl("div", "list");
    for (const id of ids) {
      const part = inimEl("div", "part");

      const head = inimEl("div", "phead");
      const pname = inimEl("div", "pname");
      pname.addEventListener("click", () => inimMoreInfo(this, id));
      const pill = inimEl("span", "pstate unavailable");
      head.append(pname, pill);

      const alerts = inimEl("div", "tags");

      const modes = inimEl("div", "modes");
      const buttons = {};
      for (const action of INIM_PARTITION_ACTIONS) {
        const b = inimEl("button");
        b.type = "button";
        b.title = action.label;
        b.append(inimIcon(action.icon), inimEl("span", null, action.short));
        b.addEventListener("click", () => this._confirmAction(id, action));
        modes.appendChild(b);
        buttons[action.key] = b;
      }

      // full-width button, shown only while there is an alarm or a memory to clear
      let reset = null;
      if (this._config.show_reset) {
        reset = inimEl("button", "reset");
        reset.type = "button";
        reset.title = "Reset memorie e allarmi";
        reset.hidden = true;
        reset.append(inimIcon("mdi:broom"), inimEl("span", null, "Cancella memorie"));
        reset.addEventListener("click", () => this._confirmReset(id));
      }

      part.append(head, alerts, modes);
      if (reset) part.appendChild(reset);

      list.appendChild(part);
      this._rows.set(id, { part, modes, pname, pill, alerts, buttons, reset, alertSig: null });
    }
    card.appendChild(list);
    root.appendChild(card);
  }

  _update() {
    if (!this._hass || !this._config) return;
    const ids = this._entityIds();
    const sig = ids.join("|") + `|${this._config.show_reset}`;
    if (sig !== this._signature) {
      this._signature = sig;
      this._build(ids);
    }
    for (const [id, els] of this._rows) {
      const st = this._hass.states[id];
      const key = st ? st.state : "unavailable";
      const a = st?.attributes || {};
      const mode = key === "unavailable" ? "unavailable" : a.mode || "unknown";
      const meta = INIM_PARTITION_MODES[mode] || INIM_PARTITION_MODES.unknown;
      els.pname.textContent = this._partitionName(id);
      els.pill.className = `pstate ${meta.cls}`;
      els.pill.textContent = meta.label;
      els.part.classList.toggle("armed", meta.cls === "armed");
      els.part.classList.toggle("unavailable", meta.cls === "unavailable");

      // Tags are rebuilt only when they change, so the blinking is not reset
      const alerts = [];
      if (a.alarm) alerts.push(["ALLARME", "", "mdi:alarm-light", true]);
      if (a.alarm_memory) alerts.push(["Memoria allarme", "memory", "mdi:alarm-light-outline", true]);
      if (a.tamper_memory) alerts.push(["Memoria manomissione", "memory", "mdi:alert-circle-outline", true]);
      if (a.tamper) alerts.push(["Manomissione", "", "mdi:alert-circle", false]);
      if (a.ready === false && key !== "unavailable" && !a.alarm)
        alerts.push(["Non pronto", "info", "mdi:door-open", false]);
      const asig = JSON.stringify(alerts);
      if (asig !== els.alertSig) {
        els.alertSig = asig;
        els.alerts.textContent = "";
        for (const [text, cls, icon, blink] of alerts) {
          const row = inimEl("span", `tag ${cls}${blink ? " blink" : ""}`);
          row.append(inimIcon(icon), document.createTextNode(text));
          els.alerts.appendChild(row);
        }
      }
      els.part.classList.toggle("alarm", !!a.alarm);

      for (const [k, b] of Object.entries(els.buttons)) {
        b.classList.toggle("active", k === mode);
        b.disabled = key === "unavailable";
      }
      if (els.reset) {
        const need = !!(a.alarm || a.alarm_memory || a.tamper_memory);
        els.reset.hidden = !need;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Editors                                                             */
/* ------------------------------------------------------------------ */

class InimEditorBase extends HTMLElement {
  _schema() {
    return [];
  }
  _labels() {
    return {};
  }
  _defaults() {
    return {};
  }

  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => this._labels()[s.name] || s.name;
      this._form.addEventListener("value-changed", (ev) => {
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: ev.detail.value },
            bubbles: true,
            composed: true,
          })
        );
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = { ...this._defaults(), ...this._config };
  }
}

class InimPrimeZonesCardEditor extends InimEditorBase {
  _schema() {
    return [
      { name: "title", selector: { text: {} } },
      {
        name: "entities",
        selector: { entity: { multiple: true, domain: "sensor", integration: "inim_prime" } },
      },
      { name: "columns", selector: { number: { min: 1, max: 12, mode: "box" } } },
      { name: "show_name", selector: { boolean: {} } },
      { name: "show_state", selector: { boolean: {} } },
      { name: "show_icons", selector: { boolean: {} } },
      { name: "commands", selector: { boolean: {} } },
      { name: "show_legend", selector: { boolean: {} } },
    ];
  }
  _labels() {
    return {
      title: "Titolo",
      entities: "Zone (vuoto = tutte le zone INIM Prime abilitate)",
      columns: "Colonne massime (su smartphone se ne adattano da sole)",
      show_name: "Mostra nome",
      show_state: "Scrivi lo stato a parole",
      show_icons: "Icona del tipo di sensore (volumetrico, finestra, …)",
      commands: "Tocco = esclusione/reinserimento con conferma",
      show_legend: "Legenda colori",
    };
  }
  _defaults() {
    return {
      columns: 6,
      show_name: true,
      show_state: true,
      show_icons: true,
      commands: true,
      show_legend: false,
    };
  }
}

class InimPrimePartitionsCardEditor extends InimEditorBase {
  _schema() {
    return [
      { name: "title", selector: { text: {} } },
      {
        name: "entities",
        selector: {
          entity: { multiple: true, domain: "alarm_control_panel", integration: "inim_prime" },
        },
      },
      { name: "show_reset", selector: { boolean: {} } },
    ];
  }
  _labels() {
    return {
      title: "Titolo",
      entities: "Settori (vuoto = tutti i settori INIM Prime abilitati)",
      show_reset: "Mostra pulsante Reset",
    };
  }
  _defaults() {
    return { show_reset: true };
  }
}

/* ------------------------------------------------------------------ */
/* Outputs card                                                        */
/* ------------------------------------------------------------------ */

class InimPrimeOutputsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tiles = new Map();
    this._signature = "";
  }

  static getConfigElement() {
    return document.createElement("inim-prime-outputs-card-editor");
  }

  static getStubConfig() {
    return { title: "Uscite", columns: 4, show_name: true };
  }

  setConfig(config) {
    this._config = { columns: 4, show_name: true, ...config };
    this._signature = "";
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) this._update();
  }

  getCardSize() {
    const n = this._tiles.size || 8;
    return 2 + Math.ceil(n / 2) * 1.2;
  }

  _entityIds() {
    const cfg = this._config;
    if (cfg.entities && cfg.entities.length) {
      return cfg.entities.map((e) => (typeof e === "string" ? e : e.entity));
    }
    const found = [];
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (id.startsWith("switch.") && st.attributes?.inim_type === "output") {
        found.push([id, st.attributes.number || 0]);
      }
    }
    return found.sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }

  _outputName(id) {
    const a = this._hass.states[id]?.attributes || {};
    return a.output_name || (a.friendly_name || id).replace(/^INIM Prime\s+/i, "");
  }

  summary() {
    if (!this._hass) return null;
    const s = { total: 0, on: 0 };
    for (const id of this._entityIds()) {
      const st = this._hass.states[id]?.state;
      if (st !== "on" && st !== "off") continue;
      s.total++;
      if (st === "on") s.on++;
    }
    return s;
  }

  _onTileClick(id) {
    const st = this._hass.states[id];
    const a = st?.attributes || {};
    const isOn = st?.state === "on";
    inimDialog({
      title: isOn ? `Disattivare l'uscita ${a.label ?? ""}?` : `Attivare l'uscita ${a.label ?? ""}?`,
      lines: [this._outputName(id), `Stato attuale: ${isOn ? "Attiva" : "Spenta"}`],
      confirmLabel: isOn ? "Disattiva" : "Attiva",
      danger: false,
      detailsLabel: "Dettagli",
      onDetails: () => inimMoreInfo(this, id),
      onConfirm: () =>
        this._hass.callService("switch", isOn ? "turn_off" : "turn_on", { entity_id: id }),
    });
  }

  _build(ids) {
    const root = this.shadowRoot;
    root.innerHTML = "";
    this._tiles.clear();

    const style = inimEl("style");
    style.textContent = INIM_TILE_CSS;
    root.appendChild(style);

    const card = inimCardShell(this._config);
    if (this._config.title) card.appendChild(inimEl("div", "title", this._config.title));

    if (!ids.length) {
      card.appendChild(
        inimEl(
          "div",
          "empty",
          "Nessuna uscita trovata. Abilita le uscite (e i comandi) dalle opzioni dell'integrazione INIM Prime."
        )
      );
      root.appendChild(card);
      return;
    }

    const grid = inimEl("div", "grid rows");
    for (const id of ids) {
      const tile = inimEl("div", "tile orow unavailable");
      inimPressable(tile, () => this._onTileClick(id));
      const ico = inimIcon("mdi:electric-switch");
      ico.classList.add("ico");
      const txt = inimEl("div", "txt");
      const nameText = inimEl("div", "name");
      const st = inimEl("div", "st");
      txt.append(nameText, st);
      tile.append(ico, txt, inimEl("span", "sw"));
      grid.appendChild(tile);
      this._tiles.set(id, { tile, ico, nameText, st });
    }
    card.appendChild(grid);
    root.appendChild(card);
  }

  _update() {
    if (!this._hass || !this._config) return;
    const ids = this._entityIds();
    const sig = ids.join("|");
    if (sig !== this._signature) {
      this._signature = sig;
      this._build(ids);
    }
    for (const [id, els] of this._tiles) {
      const st = this._hass.states[id];
      const state = st ? st.state : "unavailable";
      const cls = state === "on" ? "on" : state === "off" ? "off" : "unavailable";
      const label = state === "on" ? "Attiva" : state === "off" ? "Spenta" : "Non disponibile";
      const a = st?.attributes || {};
      els.tile.className = `tile orow ${cls}`;
      els.ico.icon = state === "on" ? "mdi:electric-switch-closed" : "mdi:electric-switch";
      const showName = this._config.show_name !== false;
      const oname = this._outputName(id);
      els.nameText.textContent = showName ? oname : "";
      els.nameText.hidden = !showName;
      // RELAY/OC1/AUX… already are their own name: do not repeat the label
      const lab = a.label && a.label !== oname ? a.label : null;
      // the row is narrow on a phone: only the state on the right, the label in the tooltip
      els.st.textContent = label;
      els.tile.title = `${oname}${lab ? ` (${lab})` : ""}: ${label}`;
      els.tile.setAttribute("aria-label", els.tile.title);
    }
  }
}

class InimPrimeOutputsCardEditor extends InimEditorBase {
  _schema() {
    return [
      { name: "title", selector: { text: {} } },
      {
        name: "entities",
        selector: { entity: { multiple: true, domain: "switch", integration: "inim_prime" } },
      },
      { name: "columns", selector: { number: { min: 1, max: 12, mode: "box" } } },
      { name: "show_name", selector: { boolean: {} } },
    ];
  }
  _labels() {
    return {
      title: "Titolo",
      entities: "Uscite (vuoto = tutte le uscite INIM Prime abilitate)",
      columns: "Colonne massime (su smartphone se ne adattano da sole)",
      show_name: "Mostra nome",
    };
  }
  _defaults() {
    return { columns: 4, show_name: true };
  }
}

/* ------------------------------------------------------------------ */
/* Combined card: summary + partitions + zones + outputs               */
/* ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ */
/* Faults block (used inside the combined card)                        */
/* ------------------------------------------------------------------ */

const INIM_FAULT_GROUPS = [
  { key: "power", label: "Alimentazione e rete", icon: "mdi:power-plug" },
  { key: "battery", label: "Batteria", icon: "mdi:battery" },
  { key: "aux", label: "Uscite di alimentazione e BUS", icon: "mdi:flash-triangle" },
  { key: "comms", label: "Comunicazioni", icon: "mdi:lan-connect" },
  { key: "wireless", label: "Wireless e periferiche", icon: "mdi:access-point" },
  { key: "panel", label: "Centrale", icon: "mdi:shield-home" },
];

const INIM_FAULTS_CSS =
  INIM_BASE_CSS +
  `
  .fl { display: flex; flex-direction: column; gap: 8px; padding: 4px 16px 16px; }
  .fg { border: 1px solid var(--divider-color); border-radius: 14px; padding: 10px 12px; }
  .fg.bad { border-color: var(--inim-alarm); }
  .fgh { display: flex; align-items: center; gap: 10px; min-height: 30px; }
  .fgh ha-icon { --mdc-icon-size: 24px; flex: 0 0 auto; color: var(--secondary-text-color); }
  .fgh .gn { font-size: 16px; font-weight: 600; line-height: 1.25; min-width: 0; }
  .fgh .gs { margin-left: auto; font-size: 14px; font-weight: 600; white-space: nowrap; color: var(--inim-ready); }
  .fg.bad .gs { color: var(--inim-alarm); }
  .fg.bad .fgh ha-icon { color: var(--inim-alarm); }
  .fi { display: flex; align-items: center; gap: 8px; margin-top: 6px; padding-left: 34px; font-size: 15px; line-height: 1.3; color: var(--inim-alarm); cursor: pointer; }
  .fi ha-icon { --mdc-icon-size: 18px; flex: 0 0 auto; }
  .fnote { padding: 6px 16px 16px; font-size: 15px; color: var(--secondary-text-color); line-height: 1.4; }
`;

class InimFaultsBlock extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
  }

  setConfig(config) {
    this._config = config || {};
    const root = this.shadowRoot;
    root.innerHTML = "";
    const style = inimEl("style");
    style.textContent = INIM_FAULTS_CSS;
    this._body = inimEl("div");
    root.append(style, this._body);
    this._sig = null;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  getCardSize() {
    return 4;
  }

  _collect() {
    const items = [];
    for (const [id, st] of Object.entries(this._hass?.states || {})) {
      if (!id.startsWith("binary_sensor.")) continue;
      const a = st.attributes || {};
      if (a.inim_type !== "fault" || a.problem === false) continue;
      items.push({
        id,
        info: false,
        group: a.group || "panel",
        name: (a.friendly_name || id).replace(/^INIM Prime\s+/i, ""),
        state: st.state,
      });
    }
    return items;
  }

  summary() {
    const items = this._collect().filter((i) => !i.info);
    const usable = items.filter((i) => i.state === "on" || i.state === "off");
    return {
      total: items.length,
      known: usable.length,
      active: usable.filter((i) => i.state === "on").length,
    };
  }

  _update() {
    if (!this._hass || !this._body) return;
    const items = this._collect();
    const sig = JSON.stringify(items.map((i) => [i.id, i.state, i.name]));
    if (sig === this._sig) return;
    this._sig = sig;

    const body = this._body;
    body.textContent = "";
    if (!items.length) {
      body.appendChild(
        inimEl("div", "fnote", "Nessun sensore di guasto: attiva la lettura dei guasti nelle opzioni dell'integrazione.")
      );
      return;
    }
    if (!items.some((i) => !i.info && (i.state === "on" || i.state === "off"))) {
      body.appendChild(inimEl("div", "fnote", "Dati dei guasti non disponibili al momento."));
      return;
    }

    const list = inimEl("div", "fl");
    for (const g of INIM_FAULT_GROUPS) {
      const members = items.filter((i) => !i.info && i.group === g.key && (i.state === "on" || i.state === "off"));
      if (!members.length) continue;
      const active = members.filter((i) => i.state === "on");
      const box = inimEl("div", "fg" + (active.length ? " bad" : ""));
      const head = inimEl("div", "fgh");
      head.append(
        inimIcon(active.length ? "mdi:alert-circle" : g.icon),
        inimEl("span", "gn", g.label),
        inimEl("span", "gs", active.length ? (active.length === 1 ? "1 guasto" : `${active.length} guasti`) : "OK")
      );
      box.appendChild(head);
      for (const f of active) {
        const row = inimEl("div", "fi");
        row.append(inimIcon("mdi:alert-outline"), document.createTextNode(f.name));
        row.addEventListener("click", () => inimMoreInfo(this, f.id));
        box.appendChild(row);
      }
      list.appendChild(box);
    }
    body.appendChild(list);
  }
}
if (!customElements.get("inim-prime-faults-block")) {
  customElements.define("inim-prime-faults-block", InimFaultsBlock);
}


/* Informational flags (not faults): shown in their own compact section.   */
/* `attention` is the state worth noticing (null = no "normal" state known) */
const INIM_INFO_DEFS = {
  smartlogos_presence: { label: "Scheda vocale SmartLogos", on: "Presente", off: "Non rilevata", attention: null, icon: "mdi:account-voice" },
  programming_status: { label: "Programmazione della centrale", on: "In corso", off: "No", attention: "on", icon: "mdi:cog-outline" },
  maintenance: { label: "Manutenzione", on: "In corso", off: "No", attention: "on", icon: "mdi:wrench-outline" },
  internet_connection: { label: "Connessione Internet", on: "Attiva", off: "Assente", attention: "off", icon: "mdi:web" },
};

const INIM_INFO_CSS =
  INIM_BASE_CSS +
  `
  .fl { display: flex; flex-direction: column; gap: 8px; padding: 4px 16px 16px; }
  .ir { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 8px 12px; border: 1px solid var(--divider-color); border-radius: 14px; cursor: pointer; }
  .ir.att { border-color: var(--inim-info); }
  .ir ha-icon { --mdc-icon-size: 24px; flex: 0 0 auto; color: var(--secondary-text-color); }
  .ir.att ha-icon { color: var(--inim-info); }
  .ir .in { font-size: 16px; font-weight: 600; line-height: 1.25; min-width: 0; }
  .ir .iv { margin-left: auto; font-size: 14px; font-weight: 600; white-space: nowrap; color: var(--secondary-text-color); }
  .ir.att .iv { color: var(--inim-info); }
  .fnote { padding: 6px 16px 16px; font-size: 15px; color: var(--secondary-text-color); line-height: 1.4; }
`;

class InimInfoBlock extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
  }

  setConfig() {
    const root = this.shadowRoot;
    root.innerHTML = "";
    const style = inimEl("style");
    style.textContent = INIM_INFO_CSS;
    this._body = inimEl("div");
    root.append(style, this._body);
    this._sig = null;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  getCardSize() {
    return 3;
  }

  _collect() {
    const items = [];
    for (const [id, st] of Object.entries(this._hass?.states || {})) {
      if (!id.startsWith("binary_sensor.")) continue;
      const a = st.attributes || {};
      const def = INIM_INFO_DEFS[a.fault_key];
      if (a.inim_type !== "fault" || a.problem !== false || !def) continue;
      const known = st.state === "on" || st.state === "off";
      items.push({
        id,
        def,
        key: a.fault_key,
        state: st.state,
        known,
        attention: known && def.attention === st.state,
      });
    }
    const order = Object.keys(INIM_INFO_DEFS);
    return items.sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key));
  }

  summary() {
    const items = this._collect();
    return {
      total: items.length,
      known: items.filter((i) => i.known).length,
      attention: items.filter((i) => i.attention).length,
    };
  }

  _update() {
    if (!this._hass || !this._body) return;
    const items = this._collect();
    const sig = JSON.stringify(items.map((i) => [i.id, i.state]));
    if (sig === this._sig) return;
    this._sig = sig;
    const body = this._body;
    body.textContent = "";
    if (!items.some((i) => i.known)) {
      body.appendChild(inimEl("div", "fnote", "Informazioni non disponibili al momento."));
      return;
    }
    const list = inimEl("div", "fl");
    for (const i of items) {
      if (!i.known) continue;
      const row = inimEl("div", "ir" + (i.attention ? " att" : ""));
      row.append(
        inimIcon(i.def.icon),
        inimEl("span", "in", i.def.label),
        inimEl("span", "iv", i.state === "on" ? i.def.on : i.def.off)
      );
      row.addEventListener("click", () => inimMoreInfo(this, i.id));
      list.appendChild(row);
    }
    body.appendChild(list);
  }
}
if (!customElements.get("inim-prime-info-block")) {
  customElements.define("inim-prime-info-block", InimInfoBlock);
}

const INIM_COMBINED_DEFAULTS = {
  show_summary: true,
  show_partitions: true,
  show_zones: true,
  show_outputs: true,
  show_faults: true,
  show_info: true,
  show_reset: true,
  commands: true,
  show_name: true,
  show_state: true,
  show_legend: false,
  show_icons: true,
  columns_zones: 6,
  columns_outputs: 4,
};

const INIM_COMBINED_CSS =
  INIM_BASE_CSS +
  `
  .summary { display: flex; flex-direction: column; gap: 10px; padding: 12px 16px 6px; }
  /* hero: the most important message on top, then one row per partition */
  .hero { border-radius: 16px; border: 2px solid var(--inim-ready); overflow: hidden; }
  .hero .top { display: flex; align-items: center; gap: 12px; padding: 14px 16px 12px; }
  .hero .top ha-icon { --mdc-icon-size: 36px; flex: 0 0 auto; }
  .hero .bt { font-size: 22px; font-weight: 700; line-height: 1.15; }
  .hero .bs { font-size: 15px; line-height: 1.35; margin-top: 2px; opacity: 0.92; }
  .hero.ok .top ha-icon, .hero.ok .bt { color: var(--inim-ready); }
  .hero.ok .bs { color: var(--secondary-text-color); opacity: 1; }
  .hero.alarm, .hero.memory { border-color: var(--inim-alarm); }
  .hero.alarm .top, .hero.memory .top { background: var(--inim-alarm); color: #fff; }
  .hero .rows:empty { display: none; }
  .hero .row { display: flex; align-items: center; gap: 10px; padding: 10px 16px; font-size: 17px; border-top: 1px solid var(--divider-color); }
  .hero .row b { flex: 1 1 auto; min-width: 0; font-weight: 600; }
  .hero .row span { font-weight: 600; text-align: right; }
  .hero .dot { width: 12px; height: 12px; border-radius: 50%; flex: 0 0 auto; background: var(--inim-ready); }
  .hero .row.disarmed span { color: var(--inim-ready); }
  .hero .row.armed .dot { background: var(--inim-armed); }
  .hero .row.armed span { color: color-mix(in srgb, var(--inim-armed) 72%, var(--primary-text-color)); }
  .hero .row.alarm .dot { background: var(--inim-alarm); }
  .hero .row.alarm span { color: var(--inim-alarm); }
  .hero .row.unavailable .dot { background: var(--divider-color); }
  .hero .row.unavailable span { color: var(--secondary-text-color); font-weight: 500; }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 14px;
    border-radius: 17px; font-size: 15px; font-weight: 600; color: #fff; --mdc-icon-size: 18px;
  }
  .pill.bad { background: var(--inim-alarm); }
  .pill.info { background: var(--inim-info); }
  .section + .section { border-top: 1px solid var(--divider-color); margin-top: 4px; }
  .sec-head {
    width: 100%; min-height: 56px; padding: 8px 16px;
    display: flex; align-items: center; gap: 10px;
    border: none; background: transparent; color: var(--primary-text-color);
    font: inherit; text-align: left; cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .sec-head .sname { font-size: 20px; font-weight: 600; }
  .sec-head .meta { margin-left: auto; font-size: 14px; color: var(--secondary-text-color); text-align: right; }
  .sec-head ha-icon { --mdc-icon-size: 26px; flex: 0 0 auto; color: var(--secondary-text-color); transition: transform 0.2s ease; }
  .sec-head .meta.badge { color: #fff; }
  .badge { display: inline-block; padding: 3px 12px; border-radius: 999px; font-size: 13px; font-weight: 700; line-height: 1.3; color: #fff; }
  .badge.ok { background: var(--inim-ready); }
  .badge.bad { background: var(--inim-alarm); }
  .badge.na { background: var(--inim-slate); }
  .badge.info { background: var(--inim-info); }
  .sec-head.collapsed ha-icon { transform: rotate(-90deg); }
`;

class InimPrimeCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._children = [];
    this._sections = {};
  }

  static getConfigElement() {
    return document.createElement("inim-prime-card-editor");
  }

  static getStubConfig() {
    return { ...INIM_COMBINED_DEFAULTS, title: "INIM Prime" };
  }

  setConfig(config) {
    this._config = { ...INIM_COMBINED_DEFAULTS, ...config };
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    this._children.forEach((c) => (c.hass = hass));
    this._updateSummary();
  }

  getCardSize() {
    return this._children.reduce(
      (n, c) => n + (c.getCardSize ? c.getCardSize() : 3),
      (this._config?.title ? 1 : 0) + (this._config?.show_summary ? 2 : 0)
    );
  }

  _build() {
    const root = this.shadowRoot;
    root.innerHTML = "";
    this._children = [];
    this._sections = {};
    this._summarySig = null;
    const c = this._config;

    const style = inimEl("style");
    style.textContent = INIM_COMBINED_CSS;

    const card = document.createElement("ha-card");
    if (c.title) card.appendChild(inimEl("div", "title", c.title));

    this._summaryEl = null;
    if (c.show_summary) {
      this._summaryEl = inimEl("div", "summary");
      card.appendChild(this._summaryEl);
    }

    const collapsed = inimLoadCollapsed();
    const add = (key, tag, label, cfg, alwaysCollapsed = false) => {
      const el = document.createElement(tag);
      el.setConfig({ ...cfg, embedded: true });
      if (this._hass) el.hass = this._hass;

      const wrap = inimEl("div", "section");
      const head = inimEl("button", "sec-head");
      head.type = "button";
      const meta = inimEl("span", "meta");
      head.append(inimEl("span", "sname", label), meta, inimIcon("mdi:chevron-down"));
      const body = inimEl("div", "sec-body");
      body.appendChild(el);

      const apply = (isCollapsed) => {
        body.hidden = isCollapsed;
        head.classList.toggle("collapsed", isCollapsed);
        head.setAttribute("aria-expanded", String(!isCollapsed));
      };
      apply(alwaysCollapsed ? true : !!collapsed[key]);
      head.addEventListener("click", () => {
        const next = !body.hidden;
        apply(next);
        if (alwaysCollapsed) return; // always starts closed: not remembered
        const all = inimLoadCollapsed();
        all[key] = next;
        inimSaveCollapsed(all);
      });

      wrap.append(head, body);
      card.appendChild(wrap);
      this._children.push(el);
      this._sections[key] = { el, meta, wrap };
    };

    if (c.show_partitions) {
      add("partitions", "inim-prime-partitions-card", "Settori", {
        entities: c.partitions,
        show_reset: c.show_reset,
      });
    }
    if (c.show_zones) {
      add("zones", "inim-prime-zones-card", "Zone", {
        entities: c.zones,
        columns: c.columns_zones,
        show_name: c.show_name,
        show_state: c.show_state,
        show_legend: c.show_legend,
        show_icons: c.show_icons,
        commands: c.commands,
      });
    }
    if (c.show_outputs) {
      add("outputs", "inim-prime-outputs-card", "Uscite", {
        entities: c.outputs,
        columns: c.columns_outputs,
        show_name: c.show_name,
      });
    }

    if (c.show_faults) {
      add("faults", "inim-prime-faults-block", "Guasti", {}, true);
    }
    if (c.show_info) {
      add("info", "inim-prime-info-block", "Info", {}, true);
    }

    if (!this._children.length) {
      card.appendChild(
        inimEl("div", "empty", "Nessuna sezione attiva: abilita settori, zone o uscite dall'editor della card.")
      );
    }
    root.append(style, card);
    this._updateSummary();
  }

  _faults() {
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (id.startsWith("binary_sensor.") && st.attributes?.inim_type === "faults_any") {
        return st.state === "on" ? st.attributes.active_faults || [] : [];
      }
    }
    return [];
  }

  _updateSummary() {
    if (!this._hass || !this._config) return;
    const p = this._sections.partitions?.el.summary?.();
    const z = this._sections.zones?.el.summary?.();
    const o = this._sections.outputs?.el.summary?.();
    const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

    // section headers: a one-line status even when the section is collapsed
    if (p) this._sections.partitions.meta.textContent = p.total ? `${plural(p.armed, "inserito", "inseriti")} su ${p.total}` : "";
    if (z) {
      this._sections.zones.meta.textContent = z.total
        ? z.attention
          ? `${z.attention} da controllare`
          : `${z.ready} ${z.ready === 1 ? "pronta" : "pronte"}`
        : "";
    }
    const fl = this._sections.faults?.el.summary?.();
    if (fl) {
      const m = this._sections.faults.meta;
      m.className = !fl.total ? "meta" : !fl.known ? "meta badge na" : fl.active ? "meta badge bad" : "meta badge ok";
      m.textContent = !fl.total ? "" : !fl.known ? "n/d" : fl.active ? "Guasto" : "OK";
    }
    const inf = this._sections.info?.el.summary?.();
    if (inf) {
      const sec = this._sections.info;
      sec.wrap.hidden = !inf.total; // no informational entities: no section
      // no badge at all when everything is normal
      sec.meta.className = !inf.known ? "meta badge na" : inf.attention ? "meta badge info" : "meta";
      sec.meta.textContent = !inf.known ? "n/d" : inf.attention ? "Attenzione" : "";
    }
    if (o) this._sections.outputs.meta.textContent = o.total ? `${o.on} ${o.on === 1 ? "attiva" : "attive"} su ${o.total}` : "";

    if (!this._summaryEl) return;
    const alarmNames = [...(p?.alarmNames || [])];
    const memNames = [...(p?.memNames || [])];
    const zoneAlarm = z?.alarmNames || [];
    const zoneMem = z?.memNames || [];
    const faults = this._faults();
    const attention = !!inf?.attention;
    const parts = this._sections.partitions?.el.describeAll?.() || [];

    const sig = JSON.stringify([alarmNames, memNames, zoneAlarm, zoneMem, faults.length, attention, parts, fl && [fl.total, fl.known, fl.active]]);
    if (sig === this._summarySig) return;
    this._summarySig = sig;

    const sum = this._summaryEl;
    sum.textContent = "";

    // hero: the single most important message; alarms are not repeated elsewhere
    const hero = inimEl("div", "hero");
    const top = inimEl("div", "top");
    const text = inimEl("div");
    const where = (names, zones) =>
      [names.join(", "), zones.length ? `zona ${zones.join(", ")}` : ""].filter(Boolean).join(" · ");
    if (alarmNames.length || zoneAlarm.length) {
      hero.classList.add("alarm");
      top.classList.add("blink");
      top.append(inimIcon("mdi:alarm-light"), text);
      text.append(inimEl("div", "bt", "ALLARME IN CORSO"), inimEl("div", "bs", where(alarmNames, zoneAlarm)));
    } else if (memNames.length || zoneMem.length) {
      hero.classList.add("memory");
      top.append(inimIcon("mdi:alarm-light-outline"), text);
      text.append(inimEl("div", "bt", "Memoria allarme"), inimEl("div", "bs", where(memNames, zoneMem)));
    } else {
      hero.classList.add("ok");
      top.append(inimIcon("mdi:shield-check"), text);
      text.append(inimEl("div", "bt", "Tutto in ordine"));
      const noFaults = fl && fl.total && fl.known && !fl.active;
      text.append(inimEl("div", "bs", noFaults ? "Nessun allarme e nessun guasto" : "Nessun allarme"));
    }
    const rows = inimEl("div", "rows");
    for (const pr of parts) {
      const row = inimEl("div", `row ${pr.cls}`);
      row.append(inimEl("i", "dot"), inimEl("b", null, pr.name), inimEl("span", null, pr.label));
      rows.appendChild(row);
    }
    hero.append(top, rows);
    sum.appendChild(hero);

    if (faults.length || attention) {
      const row = inimEl("div", "pills");
      if (faults.length) {
        const pl = inimEl("span", "pill bad");
        pl.append(inimIcon("mdi:alert-circle-outline"), document.createTextNode(plural(faults.length, "guasto", "guasti")));
        pl.title = faults.join(", ");
        row.appendChild(pl);
      }
      if (attention) {
        const pl = inimEl("span", "pill info");
        pl.append(inimIcon("mdi:information-outline"), document.createTextNode("Info: attenzione"));
        row.appendChild(pl);
      }
      sum.appendChild(row);
    }
  }
}

class InimPrimeCardEditor extends InimEditorBase {
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._form) this._form.hass = hass;
    // entity lists depend on hass: build them once hass is available
    if (first && this._config) this._render();
  }

  _options(prefix, type, labelFn) {
    const items = [];
    for (const [id, st] of Object.entries(this._hass?.states || {})) {
      if (id.startsWith(prefix) && st.attributes?.inim_type === type) {
        items.push({
          id,
          order: (st.attributes.kind === "d" ? 10000 : 0) + (Number(st.attributes.number) || 0),
          label: labelFn(st.attributes, id),
        });
      }
    }
    return items
      .sort((a, b) => a.order - b.order)
      .map((i) => ({ value: i.id, label: i.label }));
  }

  _schema() {
    const partitions = this._options("alarm_control_panel.", "partition", (a, id) =>
      (a.friendly_name || id).replace(/^INIM Prime\s+/i, "").replace(/\s+comando$/i, "")
    );
    const zones = this._options(
      "sensor.",
      "zone",
      (a, id) => `${a.label ?? ""} — ${a.zone_name || a.friendly_name || id}`
    );
    const outputs = this._options(
      "switch.",
      "output",
      (a, id) => `${a.label ?? ""} — ${a.output_name || a.friendly_name || id}`
    );
    const list = (options) => ({ select: { multiple: true, mode: "list", options } });
    const bool = { boolean: {} };
    const cols = { number: { min: 1, max: 12, mode: "box" } };
    return [
      { name: "title", selector: { text: {} } },
      { name: "show_summary", selector: bool },
      { name: "show_partitions", selector: bool },
      { name: "partitions", selector: list(partitions) },
      { name: "show_reset", selector: bool },
      { name: "show_zones", selector: bool },
      { name: "zones", selector: list(zones) },
      { name: "columns_zones", selector: cols },
      { name: "show_state", selector: bool },
      { name: "commands", selector: bool },
      { name: "show_icons", selector: bool },
      { name: "show_legend", selector: bool },
      { name: "show_outputs", selector: bool },
      { name: "outputs", selector: list(outputs) },
      { name: "columns_outputs", selector: cols },
      { name: "show_name", selector: bool },
      { name: "show_faults", selector: bool },
      { name: "show_info", selector: bool },
    ];
  }

  _labels() {
    return {
      title: "Titolo",
      show_faults: "Mostra i guasti della centrale (per tema)",
      show_info: "Mostra la sezione Info (SmartLogos, programmazione, manutenzione, Internet)",
      show_summary: "Riepilogo in alto (allarmi, guasti, zone non pronte)",
      show_partitions: "Mostra i settori",
      partitions: "Settori da mostrare (nessuna selezione = tutti)",
      show_reset: "Pulsante Reset nei settori",
      show_zones: "Mostra le zone",
      zones: "Zone da mostrare (nessuna selezione = tutte)",
      columns_zones: "Colonne massime zone (su smartphone si adattano)",
      show_state: "Scrivi lo stato delle zone a parole",
      commands: "Tocco su una zona = esclusione/reinserimento con conferma",
      show_icons: "Icona del tipo di sensore (volumetrico, finestra, …)",
      show_legend: "Legenda colori zone",
      show_outputs: "Mostra le uscite",
      outputs: "Uscite da mostrare (nessuna selezione = tutte)",
      columns_outputs: "Colonne massime uscite (su smartphone si adattano)",
      show_name: "Mostra i nomi",
    };
  }

  _defaults() {
    return { ...INIM_COMBINED_DEFAULTS };
  }
}

customElements.define("inim-prime-zones-card", InimPrimeZonesCard);
customElements.define("inim-prime-zones-card-editor", InimPrimeZonesCardEditor);
customElements.define("inim-prime-partitions-card", InimPrimePartitionsCard);
customElements.define("inim-prime-partitions-card-editor", InimPrimePartitionsCardEditor);
customElements.define("inim-prime-outputs-card", InimPrimeOutputsCard);
customElements.define("inim-prime-outputs-card-editor", InimPrimeOutputsCardEditor);
customElements.define("inim-prime-card", InimPrimeCard);
customElements.define("inim-prime-card-editor", InimPrimeCardEditor);

window.customCards = window.customCards || [];
window.customCards.push(
  {
    type: "inim-prime-card",
    name: "INIM Prime",
    description:
      "Card unica INIM Prime pensata per lo smartphone: riepilogo allarmi e guasti, settori, zone e uscite con sezioni comprimibili. I comandi chiedono sempre conferma.",
    preview: false,
  },
  {
    type: "inim-prime-zones-card",
    name: "INIM Prime - Zone",
    description:
      "Zone INIM Prime: verde pronta, grigio non pronta, trasparente esclusa, rosso allarme, rosso lampeggiante memoria allarme. Filtri e tocco = esclusione con conferma.",
    preview: false,
  },
  {
    type: "inim-prime-partitions-card",
    name: "INIM Prime - Settori",
    description:
      "Settori INIM Prime con stato e comandi (totale, perimetrale, perimetrale istantaneo, disinserisci, reset) sempre con conferma.",
    preview: false,
  },
  {
    type: "inim-prime-outputs-card",
    name: "INIM Prime - Uscite",
    description: "Uscite INIM Prime (incluse RELAY, OC1, OC2, AUX1, AUX2): attivazione/disattivazione con conferma.",
    preview: false,
  }
);
