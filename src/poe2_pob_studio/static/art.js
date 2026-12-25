// Original slot silhouettes and faceted gem sigils, bundled for offline use.
const silhouettes = [
  [/helmet/i,"M7 39V23Q9 5 24 6Q41 6 41 23V39L30 43V30L37 22L26 25L24 40L21 25L11 22L18 30V43Z"],
  [/body/i,"M4 13L16 5Q24 19 32 5L44 13L39 23L34 20L36 39L24 44L12 39L14 20L9 23Z M14 19L24 25L34 19L24 31Z"],
  [/boots/i,"M15 5H38L33 27L39 40H5Q3 33 16 28Z M15 12H36L35 16H16Z"],
  [/gloves/i,"M13 42L11 29L4 18L9 16L15 22V7H20V18L22 4H27V18L30 6H34V20L38 11H42L36 29L35 42Z"],
  [/belt/i,"M3 14H45V34H3ZM15 17V31H33V17Z M20 21H28V27H20Z"],
  [/ring/i,"M24 12A16 16 0 1 0 24.1 12M24 17A11 11 0 1 0 24.1 17M14 9L24 3L34 9L24 20Z"],
  [/amulet|charm/i,"M4 5L24 20L44 5L24 25ZM24 16L36 30L24 45L12 30Z"],
  [/flask/i,"M17 5H31V11H28V18C51 32 33 45 24 44C10 44 1 28 20 18V11H17Z"],
  [/shield|buckler/i,"M4 11L24 4L44 11Q43 34 24 45Q5 34 4 11ZM24 10L11 16L24 36Z"],
  [/bow/i,"M8 3Q53 24 8 45Q39 24 8 3ZM9 6V42H10V6ZM3 24L39 22V19L46 24L39 29V26Z"],
  [/axe|mace/i,"M5 40L36 6L41 10L10 45ZM16 7Q28 13 39 5L44 29L30 34Q33 18 16 7Z"],
  [/weapon|sword/i,"M4 40L16 28L7 20L11 18L18 23L35 5L45 3L43 14L24 30L30 38L27 41L20 33L9 45Z"],
  [/.*/,"M24 3L42 15L38 34L24 45L9 34L6 15ZM24 9L13 18L24 38L35 18Z"]
];
function studioArt(name, slot, title) {
  const icons = state.data?.icons || {};
  const url = (title && icons[title]) || icons[name];
  if (typeof url === "string" && /^https:\/\/(web\.poecdn\.com|cdn\.pathofexile\.com)\//.test(url)) {
    return `<img class="sprite game-art" src="${escapeHTML(url)}" referrerpolicy="no-referrer" alt="">`;
  }
  return fallbackArt(name, slot);
}

document.addEventListener("error", event => {
  if (event.target.classList?.contains("game-art")) event.target.outerHTML = fallbackArt("", "");
}, true);

function fallbackArt(name, slot) {
  const hash = [...String(name)].reduce((h,c)=>(h*31+c.codePointAt(0))>>>0,0);
  const gem = slot === "gem";
  const shape = silhouettes.find(([re])=>re.test(gem ? "" : slot+" "+name))[1];
  const color = "currentColor";
  const marks = ["M25 10L16 26H24L21 37L33 20H25Z","M24 11L33 23L24 36L15 23Z","M13 16L24 22L35 16L24 34Z","M14 28L24 13L34 28L24 24Z"];
  return `<svg class="sprite" viewBox="0 0 48 48" aria-hidden="true">
    <path d="${shape}" fill-rule="evenodd" fill="${color}" stroke="#dedede" stroke-width=".8"/>
    <path d="${shape}" fill-rule="evenodd" fill="#090909" opacity=".48" style="clip-path:polygon(0 100%,100% 0,100% 100%)"/>
    <path d="${gem ? marks[hash%4] : 'M24 19L28 24L24 29L20 24Z'}" fill="#fff" stroke="#090909"/>
  </svg>`;
}
