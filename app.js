const state = {
  playlists: [],
  selectedPlaylistId: null,
  selectedPlaylistName: null,
  trackNames: [],
  artists: [],
  connectionMessage: "Checking backend",
};

const elements = {};

function cacheElements() {
  const ids = [
    "connectionState",
    "selectedPlaylist",
    "trackCount",
    "playlistList",
    "detailEmpty",
    "detailView",
    "detailPlaylistName",
    "detailPlaylistId",
    "summaryTracks",
    "summaryArtists",
    "trackChips",
    "roastOutput",
    "loginButton",
    "refreshButton",
    "roastButton",
    "clearRoastButton",
    "statusMessage",
    "libraryCount",
    "playlistHint",
    "roastHint",
    "trackScope",
  ];

  for (const id of ids) {
    elements[id] = document.getElementById(id);
  }
}

function setConnectionState(text, tone = "warn") {
  const pill = elements.connectionState;
  pill.textContent = text;
  pill.classList.remove("ok", "warn");
  pill.classList.add(tone);
  state.connectionMessage = text;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizePlaylists(data) {
  if (!data) {
    return [];
  }

  if (Array.isArray(data)) {
    return data
      .map((entry) => {
        if (entry && typeof entry === "object") {
          const name = entry.name ?? entry.playlist_name ?? entry.title;
          const id = entry.id ?? entry.playlist_id;
          if (name && id) {
            return { name, id };
          }
        }
        return null;
      })
      .filter(Boolean);
  }

  if (typeof data === "object") {
    return Object.entries(data).map(([name, id]) => ({ name, id }));
  }

  return [];
}

function safeJsonParse(value) {
  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function detectTracks(payload) {
  const trackNames = [];
  const artists = new Set();

  if (payload && typeof payload === "object") {
    const songs = Array.isArray(payload.songs) ? payload.songs : [];
    for (const song of songs) {
      if (song && typeof song === "object") {
        if (song.track_name) {
          trackNames.push(song.track_name);
        }
        if (Array.isArray(song.artists)) {
          for (const artist of song.artists) {
            if (artist) {
              artists.add(artist);
            }
          }
        }
      }
    }

    if (Array.isArray(payload.artists)) {
      for (const artist of payload.artists) {
        if (artist) {
          artists.add(artist);
        }
      }
    }

    return {
      trackNames,
      artists: Array.from(artists),
      playlistName: payload.playlist_name ?? null,
    };
  }

  const rawText = String(payload ?? "");
  const trackRegex = /'track_name':\s*'([^']+)'/g;
  for (const match of rawText.matchAll(trackRegex)) {
    trackNames.push(match[1]);
  }

  const artistRegex = /'artists':\s*\[(.*?)\]/gs;
  for (const block of rawText.matchAll(artistRegex)) {
    for (const match of block[1].matchAll(/'([^']+)'/g)) {
      artists.add(match[1]);
    }
  }

  return {
    trackNames,
    artists: Array.from(artists),
    playlistName: null,
  };
}

function extractRoastText(rawText) {
  const text = String(rawText ?? "").trim();

  if (!text) {
    return "";
  }

  const parsed = safeJsonParse(text);
  if (parsed && typeof parsed === "object") {
    const candidate =
      parsed.response ?? parsed.content ?? parsed.message ?? parsed.text;

    if (typeof candidate === "string") {
      return candidate;
    }

    if (candidate != null) {
      return String(candidate);
    }
  }

  return text;
}

function renderInlineMarkdown(text) {
  return escapeHtml(String(text ?? ""))
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/_(.+?)_/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    );
}

function markdownToHtml(markdown) {
  const lines = String(markdown ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const blocks = [];
  let paragraph = [];
  let listType = null;
  let listItems = [];
  let codeLines = [];
  let inCodeBlock = false;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(`<p>${renderInlineMarkdown(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };

  const flushList = () => {
    if (listType && listItems.length) {
      blocks.push(
        `<${listType}>${listItems.map((item) => `<li>${item}</li>`).join("")}</${listType}>`,
      );
      listType = null;
      listItems = [];
    }
  };

  const flushCodeBlock = () => {
    if (codeLines.length) {
      blocks.push(
        `<pre class="roast-code"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`,
      );
      codeLines = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (inCodeBlock) {
      if (trimmed.startsWith("```")) {
        inCodeBlock = false;
        flushCodeBlock();
      } else {
        codeLines.push(line);
      }
      continue;
    }

    if (trimmed.startsWith("```")) {
      flushParagraph();
      flushList();
      inCodeBlock = true;
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const headingLevel = headingMatch[1].length;
      blocks.push(
        `<h${headingLevel} class="roast-heading">${renderInlineMarkdown(headingMatch[2])}</h${headingLevel}>`,
      );
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      blocks.push(
        `<blockquote class="roast-quote">${renderInlineMarkdown(quoteMatch[1])}</blockquote>`,
      );
      continue;
    }

    const unorderedMatch = trimmed.match(/^[-*+]\s+(.*)$/);
    if (unorderedMatch) {
      flushParagraph();
      if (listType && listType !== "ul") {
        flushList();
      }
      listType = "ul";
      listItems.push(renderInlineMarkdown(unorderedMatch[1]));
      continue;
    }

    const orderedMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (orderedMatch) {
      flushParagraph();
      if (listType && listType !== "ol") {
        flushList();
      }
      listType = "ol";
      listItems.push(renderInlineMarkdown(orderedMatch[1]));
      continue;
    }

    paragraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  flushCodeBlock();

  return blocks.join("") || `<p>${renderInlineMarkdown(markdown)}</p>`;
}

function renderRoast(markdownText) {
  elements.roastOutput.innerHTML =
    markdownToHtml(markdownText) || "<p>No roast content returned.</p>";
  elements.roastOutput.scrollTop = elements.roastOutput.scrollHeight;
}

function updateSummary() {
  elements.libraryCount.textContent = String(state.playlists.length);
  elements.trackCount.textContent = String(state.trackNames.length);
  elements.selectedPlaylist.textContent = state.selectedPlaylistName ?? "None";
  elements.trackScope.textContent =
    state.selectedPlaylistId ?? "No playlist selected";
  elements.statusMessage.textContent = state.connectionMessage;
}

function renderPlaylists() {
  const list = elements.playlistList;
  list.innerHTML = "";

  if (!state.playlists.length) {
    list.innerHTML =
      '<div class="empty-state">No playlists loaded yet. Connect Spotify to continue.</div>';
    elements.playlistHint.textContent = "No playlists available.";
    return;
  }

  elements.playlistHint.textContent = `${state.playlists.length} playlists ready.`;

  for (const playlist of state.playlists) {
    const button = document.createElement("button");
    button.className = "playlist-item";
    if (playlist.id === state.selectedPlaylistId) {
      button.classList.add("active");
    }
    button.type = "button";
    button.innerHTML = `<strong>${escapeHtml(playlist.name)}</strong><small>${escapeHtml(playlist.id)}</small>`;
    button.addEventListener("click", () => selectPlaylist(playlist));
    list.appendChild(button);
  }
}

function renderTracks() {
  const isEmpty = !state.selectedPlaylistId;
  elements.detailEmpty.classList.toggle("hidden", !isEmpty);
  elements.detailView.classList.toggle("hidden", isEmpty);

  updateSummary();

  if (isEmpty) {
    elements.roastHint.textContent = "Choose a playlist to generate a roast.";
    return;
  }

  elements.detailPlaylistName.textContent = state.selectedPlaylistName ?? "-";
  elements.detailPlaylistId.textContent = state.selectedPlaylistId ?? "-";
  elements.summaryTracks.textContent = String(state.trackNames.length);
  elements.summaryArtists.textContent = String(state.artists.length);
  elements.roastHint.textContent = `${state.trackNames.length} tracks will be used for roasting.`;

  const chips = elements.trackChips;
  chips.innerHTML = "";

  if (!state.trackNames.length) {
    chips.innerHTML =
      '<div class="empty-state">No track names could be detected from the stored payload.</div>';
    return;
  }

  for (const trackName of state.trackNames) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = trackName;
    chips.appendChild(chip);
  }
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response;
}

async function pingBackend() {
  try {
    const response = await fetch("/health", {
      method: "POST",
      credentials: "include",
    });

    if (response.ok) {
      setConnectionState("Ready", "ok");
      return;
    }
  } catch {
    // fall through to warning state
  }

  setConnectionState("Offline", "warn");
}

async function loadPlaylists() {
  setConnectionState("Loading", "warn");

  try {
    const response = await request("/home");
    const data = await response.json();
    state.playlists = normalizePlaylists(data);
    renderPlaylists();
    updateSummary();

    if (!state.playlists.length) {
      setConnectionState("Empty library", "warn");
    } else {
      setConnectionState("Library loaded", "ok");
    }
  } catch {
    state.playlists = [];
    renderPlaylists();
    setConnectionState("Login required", "warn");
    elements.roastOutput.textContent =
      "Sign in with Spotify to load playlists.";
  }
}

async function selectPlaylist(playlist) {
  state.selectedPlaylistId = playlist.id;
  state.selectedPlaylistName = playlist.name;
  state.trackNames = [];
  state.artists = [];
  renderPlaylists();
  renderTracks();

  try {
    const response = await request(
      `/playlist/tracks/${encodeURIComponent(playlist.id)}`,
    );
    const data = await response.json();
    const parsed = safeJsonParse(data) ?? data;
    const detected = detectTracks(parsed);

    state.trackNames = detected.trackNames;
    state.artists = detected.artists;

    if (detected.playlistName && !state.selectedPlaylistName) {
      state.selectedPlaylistName = detected.playlistName;
    }

    renderTracks();
  } catch {
    state.trackNames = [];
    state.artists = [];
    renderTracks();
  }
}

async function roastPlaylist() {
  if (!state.selectedPlaylistId) {
    elements.roastOutput.textContent = "Pick a playlist first.";
    return;
  }

  elements.roastOutput.textContent = "Roast incoming...\n";

  try {
    const response = await fetch(
      `/playlist/tracks/roast/${encodeURIComponent(state.selectedPlaylistId)}`,
      {
        credentials: "include",
      },
    );

    if (!response.ok) {
      throw new Error(`Request failed: ${response.status}`);
    }

    const output = await response.text();
    const roastText = extractRoastText(output);
    renderRoast(roastText);
  } catch {
    renderRoast(
      "Roast request failed. Make sure the backend and OAuth session are active.",
    );
  }
}

function clearRoast() {
  renderRoast("Waiting for a playlist.");
}

function bindEvents() {
  elements.loginButton.addEventListener("click", () => {
    window.location.href = "/login";
  });

  elements.refreshButton.addEventListener("click", loadPlaylists);
  elements.roastButton.addEventListener("click", roastPlaylist);
  elements.clearRoastButton.addEventListener("click", clearRoast);
}

async function init() {
  cacheElements();
  bindEvents();
  clearRoast();
  renderPlaylists();
  renderTracks();
  await pingBackend();
  await loadPlaylists();
}

document.addEventListener("DOMContentLoaded", init);
