"use strict";

const find = id => document.getElementById(id);
const parents = new Map();
const people = new Map();
const events = new Map();
const paths = new Map();
const branchNames = new Map([
  ["father/father", ["Hubbard", "#456756"]],
  ["father/mother", ["Alexander", "#718970"]],
  ["mother/father", ["Burket", "#ae8050"]],
  ["mother/mother", ["Ellerman", "#9c6257"]]
]);
let root;
let selected;

function make(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

function button(label, click) {
  const node = make("button", label);
  node.type = "button";
  node.className = "tree-card";
  node.addEventListener("click", click);
  return node;
}

function searchable(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function lifeDates(person) {
  const birth = person.birth_date?.match(/\b\d{4}\b/)?.[0];
  const death = person.death_date?.match(/\b\d{4}\b/)?.[0];
  return birth || death ? " · " + (birth || "?") + "–" + (death || "?") : "";
}

function titleFor(person) {
  return person.generation === 0 ? "Starting person" : person.name;
}

function profile(person) {
  selected = person.person_id;
  for (const card of document.querySelectorAll("#tree-root .tree-card")) {
    card.setAttribute("aria-pressed", String(card.dataset.person === selected));
  }

  const heading = make("h2", titleFor(person));
  heading.id = "profile-title";
  const panel = find("tree-profile");
  panel.replaceChildren(heading, make("p", "Generation " + person.generation));

  const personEvents = events.get(selected) || [];
  if (!personEvents.length) panel.append(make("p", "No recorded life events."));
  for (const event of personEvents) {
    const section = make("section");
    section.className = "tree-event";
    section.append(make("h3", capitalize(event.event_type)),
      make("p", [event.date, event.place_original].filter(Boolean).join(" · ") || "Details unknown"));
    if (event.map_place && event.map_place !== event.place_original) {
      section.append(make("p", "Mapped as " + event.map_place));
    }
    if (event.notes) section.append(make("p", event.notes));
    if (Number.isFinite(event.latitude) && Number.isFinite(event.longitude)) {
      const link = make("a", "Show on family map ↗");
      link.href = "./?" + new URLSearchParams({ person: selected, event: event.event_id });
      section.append(link);
    }
    panel.append(section);
  }

  const links = parents.get(selected) || [];
  if (links.length) {
    const list = make("ul");
    for (const { parent_id, role } of links) {
      const item = make("li");
      item.append(button(capitalize(role) + " · " + people.get(parent_id).name,
        () => reveal(parent_id)));
      list.append(item);
    }
    panel.append(make("h3", "Recorded parents"), list);
  }
  if (window.matchMedia("(max-width: 700px)").matches) panel.focus();
}

function buildNode(person, trail, roleTrail) {
  const item = make("li");
  item.className = "tree-node";
  item.dataset.person = person.person_id;
  const branch = branchNames.get(roleTrail.join("/"));
  if (branch) {
    item.classList.add("tree-branch");
    item.style.setProperty("--branch-color", branch[1]);
  }
  const role = roleTrail.at(-1);
  if (role) item.append(make("span", branch ? branch[0] + " branch" : capitalize(role)));
  if (role) item.firstElementChild.className = "tree-relationship";
  const card = button(titleFor(person) + lifeDates(person), () => profile(person));
  card.dataset.person = person.person_id;
  card.setAttribute("aria-pressed", String(person.person_id === selected));
  item.append(card);

  const links = (parents.get(person.person_id) || []).filter(link => !trail.includes(link.parent_id));
  if (!links.length) return item;
  const disclosure = make("details");
  const summary = make("summary", "Parents · " + links.length + " recorded");
  disclosure.append(summary);
  item.append(disclosure);
  function showParents() {
    if (disclosure.children.length > 1) return;
    const list = make("ul");
    for (const { parent_id, role } of links) {
      list.append(buildNode(people.get(parent_id), [...trail, person.person_id], [...roleTrail, role]));
    }
    disclosure.append(list);
  }
  disclosure.addEventListener("toggle", () => {
    if (disclosure.open) showParents();
  });
  item.openParents = () => {
    disclosure.open = true;
    showParents();
    return disclosure.lastElementChild;
  };
  if (roleTrail.length < 2) item.openParents();
  return item;
}

function reveal(id) {
  const path = paths.get(id);
  if (!path) return;
  let list = find("tree-root").firstElementChild;
  let item;
  for (const personId of path) {
    item = [...list.children].find(node => node.dataset.person === personId);
    if (personId !== id) list = item.openParents();
  }
  item.scrollIntoView({ block: "nearest" });
  const card = item.querySelector(".tree-card");
  card.focus({ preventScroll: true });
  profile(people.get(id));
}

function reset() {
  const list = make("ul");
  list.append(buildNode(root, [], []));
  find("tree-root").replaceChildren(list);
  find("person-query").value = "";
  search();
  profile(root);
}

function search() {
  const query = searchable(find("person-query").value);
  const results = find("tree-results");
  results.hidden = !query;
  results.replaceChildren();
  if (!query) return;
  const matches = [...people.values()].filter(person =>
    paths.has(person.person_id) && searchable(titleFor(person)).includes(query));
  results.append(make("p", matches.length === 0 ? "No matching names." :
    matches.length > 30 ? "Showing the first 30 of " + matches.length + " matches." :
    matches.length + (matches.length === 1 ? " match" : " matches")));
  const list = make("ul");
  for (const person of matches.slice(0, 30)) {
    const item = make("li");
    item.append(button(titleFor(person) + lifeDates(person), () => reveal(person.person_id)));
    list.append(item);
  }
  results.append(list);
}

async function loadTree() {
  const response = await fetch("../data/processed/atlas/families.json");
  if (!response.ok) throw new Error("Family data unavailable");
  const data = await response.json();
  for (const person of data.people) {
    if (person.generation <= 12) people.set(person.person_id, person);
  }
  for (const link of data.relationships) {
    if (!people.has(link.child_id) || !people.has(link.parent_id)) continue;
    if (!parents.has(link.child_id)) parents.set(link.child_id, []);
    parents.get(link.child_id).push(link);
  }
  for (const event of data.events) {
    if (!events.has(event.person_id)) events.set(event.person_id, []);
    events.get(event.person_id).push(event);
  }
  root = [...people.values()].find(person => person.generation === 0);
  if (!root) throw new Error("Starting person missing");
  function indexPath(id, trail) {
    if (paths.has(id)) return;
    const path = [...trail, id];
    paths.set(id, path);
    for (const link of parents.get(id) || []) indexPath(link.parent_id, path);
  }
  indexPath(root.person_id, []);
  find("tree-status").textContent = (paths.size - 1) + " direct ancestors · Generations 0–12";
  find("tree-layout").hidden = false;
  find("person-query").addEventListener("input", search);
  find("find-person").addEventListener("submit", event => {
    event.preventDefault();
    find("tree-results").querySelector("button")?.click();
  });
  find("tree-reset").addEventListener("click", reset);
  reset();
}

loadTree().catch(error => {
  find("tree-status").textContent = "Could not load the family tree. Open it through your local atlas server and check that families.json is in data/processed/atlas.";
  console.error(error);
});
