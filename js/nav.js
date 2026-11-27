// Barra "liquid glass" in alto al centro (tutte le pagine).
// In cima alla pagina e' aperta (logo + voci + Esplora); dopo aver iniziato a scorrere diventa compatta
// (solo logo + Esplora). Si riapre passandoci sopra col mouse, con la tastiera o con un tocco.
// Sul telefono parte compatta; aperta diventa di due righe (le voci sotto il logo).
// Sulla home js/apertura.js la tiene anche nascosta finche' il logo non si e' formato (classe "nascosta").
const nav = document.getElementById("nav-vetro");

if (nav) {
  const SOGLIA = 80;          // pixel di scorrimento dopo i quali la barra si compatta
  const SPAZIO = 12;          // spazio tra logo ed Esplora quando la barra e' compatta (come nel CSS: margin 0 6px)
  let aperta = false;         // aperta a mano (mouse, tastiera, tocco)
  let yApertura = 0;

  const logo = nav.querySelector(".nav-logo");
  const voci = nav.querySelector(".nav-voci");
  const cta = nav.querySelector(".nav-cta");

  const telefono = window.matchMedia("(max-width: 640px)");   // sul telefono la barra aperta non ci sta: parte compatta
  const aggiorna = () => nav.classList.toggle("compatta", (telefono.matches || window.scrollY > SOGLIA) && !aperta);
  const apri = () => { aperta = true; yApertura = window.scrollY; aggiorna(); };
  const chiudi = () => { aperta = false; aggiorna(); };

  // Misura le parti della barra e le passa al CSS come variabili. Servono perche' le animazioni CSS
  // funzionano solo tra due misure precise: cosi' apertura e chiusura vanno esattamente dalla misura
  // chiusa a quella aperta (senza "tempi morti"), anche se cambia la lingua o arriva il carattere.
  function misura() {
    const s = getComputedStyle(nav);
    const n = v => parseFloat(v) || 0;
    const margineLogo = n(getComputedStyle(logo).marginLeft) + n(getComputedStyle(logo).marginRight);
    // larghezza della barra chiusa sul telefono: bordi + spazi interni + logo + spazio + Esplora
    const compatta = n(s.borderLeftWidth) + n(s.borderRightWidth) + n(s.paddingLeft) + n(s.paddingRight)
      + logo.getBoundingClientRect().width + margineLogo + SPAZIO + cta.getBoundingClientRect().width;
    nav.style.setProperty("--l-compatta", `${Math.ceil(compatta)}px`);
    // larghezza e altezza delle voci (scrollWidth/scrollHeight contano anche la parte nascosta); +1 px di margine
    nav.style.setProperty("--l-voci", `${voci.scrollWidth + 1}px`);
    nav.style.setProperty("--a-voci", `${voci.scrollHeight + 1}px`);
  }

  window.addEventListener("scroll", () => {
    if (aperta && Math.abs(window.scrollY - yApertura) > 60) aperta = false;   // riscorrendo si richiude
    aggiorna();
  }, { passive: true });
  // solo il mouse vero apre/chiude al passaggio (sul telefono il tocco simulerebbe un "passaggio" e la barra
  // si aprirebbe e il link si aprirebbe insieme): il tocco e' gestito dal "click" qui sotto
  nav.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") apri(); });
  nav.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") chiudi(); });
  // il focus apre la barra solo se arriva dalla tastiera (:focus-visible). Sul telefono (Android) anche il tocco
  // da' il focus al link: aprendo qui, il "click" subito dopo troverebbe la barra gia' aperta e seguirebbe il link
  nav.addEventListener("focusin", e => {
    let daTastiera = true;
    try { daTastiera = e.target.matches(":focus-visible"); } catch { /* browser vecchio: si apre comunque */ }
    if (daTastiera) apri();
  });
  nav.addEventListener("focusout", e => { if (!nav.contains(e.relatedTarget)) chiudi(); });
  // tocco sulla barra compatta (fuori dal pulsante Esplora): prima la apre, al tocco successivo si naviga
  nav.addEventListener("click", e => {
    if (nav.classList.contains("compatta") && !e.target.closest(".nav-cta")) {
      e.preventDefault();
      apri();
    }
  });
  // tocco fuori dalla barra aperta (utile sul telefono, dove non c'e' il "mouse che esce"): si richiude
  document.addEventListener("click", e => { if (aperta && !nav.contains(e.target)) chiudi(); });
  telefono.addEventListener("change", () => { misura(); aggiorna(); });
  window.addEventListener("resize", misura);

  // quando cambiano le misure del logo, di Esplora o delle voci (lingua, carattere caricato) si rimisura
  if ("ResizeObserver" in window) {
    const osservatore = new ResizeObserver(misura);
    [logo, cta, ...voci.children].forEach(el => osservatore.observe(el));
  }

  // stato iniziale senza animazioni: classe "ferma", poi la si toglie dopo due fotogrammi (gia' disegnati)
  nav.classList.add("ferma");
  aggiorna();
  misura();
  requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.remove("ferma")));
}
