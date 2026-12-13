// Icon SVG vẽ sẵn trong mã (không tải file ngoài, hợp với CSP chặt). Nét theo màu chữ (currentColor).
const P: Record<string, string> = {
  home: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  pen: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 1 1 3 3L12 15l-4 1 1-4Z"/>',
  cal: '<path d="M21 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M16 2v4M8 2v4M3 10h6"/><circle cx="17" cy="17" r="5"/><path d="M17 15v2l1.5 1"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m7 15 4-4 3 3 6-6"/><path d="M16 8h4v4"/>',
  gear: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.8l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.8v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  logs: '<path d="M15 12h-5M15 8h-5M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>',
};

export const icon = (name: string, cls = "i") =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ""}</svg>`;

// Ô "AI": nền màu chuyển tím → xanh → ngọc xoay chậm, chữ AI trắng có ánh sáng quét qua, ngôi sao nhỏ nhấp nháy.
const aiMark = (id: string, anim = true) => `<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset=".55" stop-color="#3b82f6"/><stop offset="1" stop-color="#06b6d4"/>${anim ? '<animateTransform attributeName="gradientTransform" type="rotate" values="0 .5 .5;360 .5 .5" dur="9s" repeatCount="indefinite"/>' : ""}</linearGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="${id}c"><rect width="40" height="40" rx="11"/></clipPath></defs>
<rect width="40" height="40" rx="11" fill="url(#${id}g)"/>
<path d="M6 30h4M30 10h4M8 34v-3M33 7v3" stroke="#fff" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/>
<circle cx="8" cy="30" r="1.6" fill="#fff" fill-opacity=".6"/><circle cx="33" cy="10" r="1.6" fill="#fff" fill-opacity=".6"/>
<text x="20" y="27" text-anchor="middle" font-family="system-ui,-apple-system,'Segoe UI',Roboto,sans-serif" font-size="18" font-weight="800" letter-spacing="-.5" fill="#fff">AI</text>
<path d="M31.5 4.5c.3 1.8 1.1 2.6 2.9 2.9-1.8.3-2.6 1.1-2.9 2.9-.3-1.8-1.1-2.6-2.9-2.9 1.8-.3 2.6-1.1 2.9-2.9Z" fill="#fff">${anim ? '<animate attributeName="opacity" values="1;.25;1" dur="2.4s" repeatCount="indefinite"/>' : ""}</path>
${anim ? `<g clip-path="url(#${id}c)"><rect x="-30" y="-10" width="18" height="60" fill="url(#${id}s)" transform="rotate(20)"><animate attributeName="x" values="-40;60;60" keyTimes="0;.45;1" dur="4.5s" repeatCount="indefinite"/></rect></g>` : ""}</svg>`;

// Nón ông già Noel cho chữ O.
const HAT = `<svg class="hat" viewBox="0 0 40 34" aria-hidden="true"><path d="M5 25Q9 8 23 5Q33 3 36 13Q31 10 27 12Q29 18 31 25Z" fill="#e11d48"/>
<path d="M9 24Q13 12 22 8" stroke="#fff" stroke-opacity=".25" stroke-width="2" fill="none" stroke-linecap="round"/>
<rect x="2" y="22" width="32" height="8.5" rx="4.25" fill="#fff"/><circle cx="36" cy="14" r="4" fill="#fff"/></svg>`;

/** Logo: ô AI sinh động, chữ Opalina có chữ O đội nón Noel, tuyết rơi quanh logo. */
export const logo = (big = false) => `<span class="logo${big ? " big" : ""}"><span class="mark" aria-hidden="true">${aiMark(big ? "lb" : "lh")}</span>
<span class="wm"><b><span class="o">O${HAT}</span>palina</b><small>Affiliate</small></span><span class="snow" aria-hidden="true">${"<i></i>".repeat(10)}</span></span>`;

/** Favicon: ô AI tĩnh kèm nón Noel nhỏ (không chuyển động để trình duyệt vẽ nhanh). */
export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="translate(0 6)">${aiMark("f", false).replace('<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">', '<svg width="42" height="42" viewBox="0 0 40 40">')}</g>
<g transform="translate(24 -1) rotate(18) scale(.62)"><path d="M5 25Q9 8 23 5Q33 3 36 13Q31 10 27 12Q29 18 31 25Z" fill="#e11d48"/><rect x="2" y="22" width="32" height="8.5" rx="4.25" fill="#fff"/><circle cx="36" cy="14" r="4" fill="#fff"/></g></svg>`;
