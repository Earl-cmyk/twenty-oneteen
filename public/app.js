const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const signupView = $("#signup-view");
const dateView = $("#date-view");
const signupForm = $("#signup-form");
const roomInput = $("#room-code");
const nameInput = $("#nickname");
const signupError = $("#signup-error");
const waitingNote = $("#waiting-note");
const leaveRoomButton = $("#leave-room");
const signupState = { roomCode: "", role: "", nickname: "" };
let roomPollTimer = null;
let presentationReady = false;
let renderedMusicSignature = null;

function startRoomPolling() {
  if (!roomPollTimer) roomPollTimer = window.setInterval(refreshRoom, 4000);
}

function showSignupMessage(message, isError = false) {
  signupError.textContent = message;
  signupError.style.color = isError ? "#bd4d65" : "#806b77";
}

function setDateVisible(players) {
  if (!players.boy || !players.girl) return;
  signupView.hidden = true;
  dateView.hidden = false;
  $("#hero-baby-name").textContent = players.girl;
  if (!presentationReady) {
    setupPresentation();
    presentationReady = true;
  }
  loadMedia("music");
  loadMedia("movies");
  setupBoard();
}

function setupPresentation() {
  const slides = $$(".date-slide", dateView);
  const progress = $("#slide-progress");
  const counter = $("#slide-counter");
  const title = $("#slide-title");
  const previous = $("#slide-previous");
  const next = $("#slide-next");
  let activeIndex = 0;

  const tabs = slides.map((slide, index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "slide-progress-dot";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-label", `Go to ${slide.dataset.slideTitle}`);
    tab.setAttribute("aria-controls", slide.id);
    tab.textContent = String(index + 1).padStart(2, "0");
    tab.addEventListener("click", () => showSlide(index));
    progress.append(tab);
    return tab;
  });

  function showSlide(index) {
    activeIndex = Math.max(0, Math.min(slides.length - 1, index));
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeIndex;
      slide.hidden = !active;
      slide.classList.toggle("active", active);
      slide.setAttribute("aria-hidden", String(!active));
      if (active) slide.scrollTop = 0;
    });
    tabs.forEach((tab, tabIndex) => {
      const active = tabIndex === activeIndex;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    title.textContent = slides[activeIndex].dataset.slideTitle;
    counter.textContent = `${String(activeIndex + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    previous.disabled = activeIndex === 0;
    next.innerHTML = activeIndex === slides.length - 1
      ? "<span>Start again</span> ↻"
      : "<span>Next</span> →";
    const targetHash = `#${slides[activeIndex].id}`;
    if (window.location.hash !== targetHash) history.replaceState(null, "", targetHash);
  }

  previous.addEventListener("click", () => showSlide(activeIndex - 1));
  next.addEventListener("click", () => showSlide(activeIndex === slides.length - 1 ? 0 : activeIndex + 1));
  dateView.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const targetId = link.getAttribute("href").slice(1);
    const targetIndex = targetId === "top"
      ? 0
      : slides.findIndex((slide) => slide.id === targetId);
    if (targetIndex < 0) return;
    event.preventDefault();
    showSlide(targetIndex);
  });
  document.addEventListener("keydown", (event) => {
    if (dateView.hidden || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest("input, textarea, select, button, a, audio, video, [contenteditable=true]")) return;
    if (event.key === "ArrowRight") showSlide(activeIndex + 1);
    if (event.key === "ArrowLeft") showSlide(activeIndex - 1);
  });
  document.body.classList.add("date-presenting");
  const requestedIndex = slides.findIndex((slide) => `#${slide.id}` === window.location.hash);
  showSlide(requestedIndex >= 0 ? requestedIndex : 0);
}

async function refreshRoom() {
  if (!signupState.roomCode) return;
  try {
    const response = await fetch(`/api/room/${signupState.roomCode}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not check the room.");
    const playerNames = Object.values(data.players);
    if (playerNames.length) {
      waitingNote.hidden = false;
      $("#waiting-name").textContent = signupState.nickname || "baby";
      $("#waiting-copy").textContent = data.players.boy && data.players.girl
        ? "You’re both here. Let the date begin!"
        : "Waiting for your other half to sign up with this code.";
      leaveRoomButton.hidden = data.players.boy && data.players.girl ? true : false;
    }
    setDateVisible(data.players);
  } catch (error) {
    showSignupMessage(error.message, true);
  }
}

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showSignupMessage("");
  const formData = new FormData(signupForm);
  const payload = {
    nickname: String(formData.get("nickname") || "").trim(),
    role: formData.get("role"),
    roomCode: String(formData.get("roomCode") || "").trim(),
  };
  try {
    const response = await fetch("/api/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not join your date.");
    signupState.roomCode = payload.roomCode;
    signupState.role = payload.role;
    signupState.nickname = payload.nickname;
    startRoomPolling();
    localStorage.setItem("birthday-date-room", payload.roomCode);
    localStorage.setItem("birthday-date-role", payload.role);
    localStorage.setItem("birthday-date-nickname", payload.nickname);
    $("#waiting-name").textContent = payload.nickname;
    waitingNote.hidden = false;
    showSignupMessage("");
    setDateVisible(data.players);
    if (!data.players.boy || !data.players.girl) leaveRoomButton.hidden = false;
    else leaveRoomButton.hidden = true;
  } catch (error) {
    showSignupMessage(error.message, true);
  }
});

leaveRoomButton.addEventListener("click", () => {
  const roomCode = roomInput.value;
  signupForm.reset();
  roomInput.value = roomCode;
  nameInput.focus();
  signupState.role = "";
  signupState.nickname = "";
  waitingNote.hidden = true;
  leaveRoomButton.hidden = true;
  showSignupMessage("Use the same 4-digit room code, then choose the other signup.");
});

const rememberedRoom = localStorage.getItem("birthday-date-room") || "";
if (rememberedRoom) {
  signupState.roomCode = rememberedRoom;
  signupState.role = localStorage.getItem("birthday-date-role") || "";
  signupState.nickname = localStorage.getItem("birthday-date-nickname") || "";
  roomInput.value = rememberedRoom;
  refreshRoom();
  startRoomPolling();
}

async function loadMedia(kind) {
  try {
    const response = await fetch(`/api/media/${kind}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Could not load ${kind}.`);
    if (kind === "music") renderMusic(data.files);
    else renderMovies(data.files);
  } catch (error) {
    const target = kind === "music" ? $("#music-empty") : $("#movie-empty");
    target.textContent = error.message;
  }
}

function renderMusic(files) {
  const list = $("#music-list");
  $("#music-empty").hidden = files.length > 0;
  const signature = JSON.stringify(files.map((file) => file.url));
  if (signature === renderedMusicSignature) return;
  renderedMusicSignature = signature;

  const player = $("#audio-player");
  const currentSource = player.currentSrc || player.src;
  let currentIndex = files.findIndex((file) => new URL(file.url, window.location.href).href === currentSource);
  if (currentIndex < 0 && currentSource) {
    player.pause();
    player.removeAttribute("src");
    player.load();
  }

  const buttons = files.map((file, index) => {
    const button = document.createElement("button");
    button.className = "track-button";
    button.type = "button";
    button.textContent = file.name.replace(/\.[^.]+$/, "");
    button.setAttribute("aria-label", `Play track ${index + 1}: ${file.name}`);
    button.addEventListener("click", () => playTrack(index));
    return button;
  });
  list.replaceChildren(...buttons);

  function updateSelection() {
    buttons.forEach((button, index) => button.classList.toggle("active", index === currentIndex));
  }

  function playTrack(index) {
    currentIndex = index;
    player.src = files[index].url;
    player.load();
    updateSelection();
    $("#music-status").textContent = `READY · ${String(index + 1).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
    player.play().catch(() => {
      $("#music-status").textContent = `PRESS PLAY · ${String(index + 1).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
    });
  }

  player.onplay = () => {
    $("#music-status").textContent = `NOW PLAYING · ${String(currentIndex + 1).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
  };
  player.onpause = () => {
    if (!player.ended && currentIndex >= 0) {
      $("#music-status").textContent = `PAUSED · ${String(currentIndex + 1).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
    }
  };
  player.onended = () => {
    if (currentIndex + 1 < files.length) {
      playTrack(currentIndex + 1);
    } else if (currentIndex >= 0) {
      $("#music-status").textContent = `PLAYLIST COMPLETE · ${String(files.length).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
    }
  };

  if (files.length && currentIndex < 0) {
    currentIndex = 0;
    player.src = files[0].url;
  }
  updateSelection();
  if (files.length) {
    $("#music-status").textContent = `PLAYLIST READY · ${String(currentIndex + 1).padStart(2, "0")} / ${String(files.length).padStart(2, "0")}`;
  } else {
    $("#music-status").textContent = "OUR DATE PLAYLIST";
  }
}

function renderMovies(files) {
  const list = $("#movie-list");
  list.replaceChildren();
  $("#movie-empty").hidden = files.length > 0;
  const player = $("#movie-player");
  files.forEach((file) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "movie-pick";
    button.textContent = `▶  ${file.name.replace(/\.[^.]+$/, "")}`;
    button.addEventListener("click", () => {
      player.src = file.url;
      $("#movie-placeholder").hidden = true;
      $$(".movie-pick", list).forEach((item) => item.classList.toggle("active", item === button));
      player.play().catch(() => {});
    });
    list.append(button);
  });
}

const games = {
  tictactoe: () => `
    <div class="game-center"><h3>Three in a row, baby.</h3><p class="game-subtitle">You’re 💗 and I’m 🌸. Take turns on the same board.</p>
      <div class="ttt-board">${Array.from({ length: 9 }, (_, i) => `<button class="ttt-cell" data-cell="${i}" aria-label="Square ${i + 1}"></button>`).join("")}</div>
      <p id="ttt-result" class="game-result">💗 goes first!</p><button class="mini-button" id="ttt-reset">Play again</button>
    </div>`,
  truthlie: () => `
    <div class="game-center"><h3>Two truths &amp; a lie</h3><p class="game-subtitle">A tiny throwback to our old game. Which one’s the lie?</p>
      <div class="choice-buttons">
        <button class="answer-button" data-feedback="Aww, you remembered that one. 💗">We have a favorite call sign.</button>
        <button class="answer-button" data-feedback="Not a lie — I’d pick you every time. 🌸">You’re my favorite person.</button>
        <button class="answer-button" data-feedback="Ha! You found the silly lie. I would never trade you. ✨">I only love you on Tuesdays.</button>
      </div><p class="game-feedback" aria-live="polite"></p>
    </div>`,
  family: () => `
    <div class="game-center"><h3>Family Feud: us edition</h3><p class="game-subtitle">Name something that makes any date feel special. Flip an answer!</p>
      <div class="choice-buttons">
        <button class="answer-button" data-feedback="Ding! Good conversation — 32 points!">Good conversation</button>
        <button class="answer-button" data-feedback="Ding! A thoughtful little surprise — 25 points!">A thoughtful surprise</button>
        <button class="answer-button" data-feedback="Top answer! Just being together — 43 points!">Being together</button>
        <button class="answer-button" data-feedback="Ding! Sharing something yummy — 18 points!">Good food</button>
      </div><p class="game-feedback" aria-live="polite"></p>
    </div>`,
  millionaire: () => `
    <div class="game-center"><h3>Who wants to be a millionaire?</h3><p class="game-subtitle">For one million kisses: who’s my favorite person in the whole world?</p>
      <div class="choice-buttons">
        <button class="answer-button" data-feedback="That’s right. You just won one million kisses, birthday girl. 💋">Baby</button>
        <button class="answer-button" data-feedback="Hmm… sounds a lot like you to me. Try again, baby.">My favorite human</button>
        <button class="answer-button" data-feedback="Final answer? You already know it’s you. 💗">The birthday girl</button>
      </div><p class="game-feedback" aria-live="polite"></p>
    </div>`,
  deal: () => `
    <div class="game-center"><h3>Deal or no deal, baby?</h3><p class="game-subtitle">Pick a little mystery box. The birthday girl always wins.</p>
      <div class="deal-boxes"><button class="deal-box" data-prize="A forehead kiss, delivered immediately. 😚">🎁</button><button class="deal-box" data-prize="One wish from your very devoted boyfriend. ✨">🎀</button><button class="deal-box" data-prize="Unlimited cuddles, redeemable forever. 🧸">💌</button></div>
      <p class="game-feedback" aria-live="polite">Choose your box!</p>
    </div>`,
};

function setupGames() {
  const stage = $("#game-stage");
  let board = Array(9).fill("");
  let turn = "💗";
  let finished = false;
  function renderGame(name) {
    stage.innerHTML = games[name]();
    if (name === "tictactoe") {
      board = Array(9).fill("");
      turn = "💗";
      finished = false;
      const cells = $$(".ttt-cell", stage);
      const result = $("#ttt-result", stage);
      const reset = () => {
        board = Array(9).fill("");
        turn = "💗";
        finished = false;
        cells.forEach((cell) => { cell.textContent = ""; cell.disabled = false; });
        result.textContent = "💗 goes first!";
      };
      cells.forEach((cell, index) => cell.addEventListener("click", () => {
        if (board[index] || finished) return;
        board[index] = turn;
        cell.textContent = turn;
        const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
        if (wins.some((line) => line.every((spot) => board[spot] === turn))) {
          result.textContent = `${turn} wins! Winner gets a birthday kiss. ♡`;
          finished = true;
        } else if (board.every(Boolean)) {
          result.textContent = "A perfect tie. One kiss each. ♡";
          finished = true;
        } else {
          turn = turn === "💗" ? "🌸" : "💗";
          result.textContent = `${turn}’s turn!`;
        }
      }));
      $("#ttt-reset", stage).addEventListener("click", reset);
      return;
    }
    $$(".answer-button", stage).forEach((button) => button.addEventListener("click", () => {
      $(".game-feedback", stage).textContent = button.dataset.feedback;
    }));
    $$(".deal-box", stage).forEach((button) => button.addEventListener("click", () => {
      $(".game-feedback", stage).textContent = button.dataset.prize;
      $$(".deal-box", stage).forEach((box) => { box.disabled = true; box.textContent = "♡"; });
      button.textContent = "💝";
    }));
  }
  $("#game-list").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-game]");
    if (!tab) return;
    $$(".game-tab", $("#game-list")).forEach((button) => button.classList.toggle("active", button === tab));
    renderGame(tab.dataset.game);
  });
  renderGame("tictactoe");
}

function setupCake() {
  const recipe = { sponge: "strawberry", layers: 2, frosting: "pink" };
  const frostingColors = {
    pink: { name: "Strawberry pink", top: "#f6a9c1", body: "#e986a6" },
    cream: { name: "Vanilla buttercream", top: "#fff0cc", body: "#ebd3a8" },
    lavender: { name: "Lavender cloud", top: "#dec4ef", body: "#bfa0db" },
    chocolate: { name: "Chocolate fudge", top: "#a87563", body: "#805447" },
  };
  const spongeColors = { strawberry: "#e99bad", chocolate: "#895940", mocha: "#9b725a" };
  const decorations = [
    { emoji: "🍓", name: "Strawberry", aria: "strawberry" },
    { emoji: "🌸", name: "Flower", aria: "flower" },
    { emoji: "🎀", name: "Ribbon", aria: "ribbon" },
    { emoji: "🍒", name: "Cherry", aria: "cherry" },
    { emoji: "✨", name: "Sprinkles", aria: "sparkles" },
    { emoji: "💗", name: "Heart", aria: "heart" },
  ];
  const cake = $("#cake-preview");
  const scene = $("#cake-scene");
  const controls = $("#cake-controls");
  const station = $("#kitchen-action-scene");
  const status = $("#cake-status");
  const progress = $("#cake-progress");
  const steps = ["Prep", "Mix", "Bake", "Layers", "Frost", "Decorate"];
  let step = 0;
  let eggs = 0;
  let flourAdded = false;
  const addedIngredients = new Set();
  const placedDecorations = [];
  let selectedDecoration = "🍓";
  let busy = false;
  let actionTimer;
  let bakeTimer;
  let bakeSeconds = 7;

  function progressIndex() {
    if (step <= 2) return 0;
    if (step <= 4) return 1;
    if (step === 5) return 2;
    if (step === 6) return 3;
    if (step === 7) return 4;
    return 5;
  }

  function renderProgress() {
    const active = progressIndex();
    const items = [];
    steps.forEach((label, index) => {
      const item = document.createElement("span");
      item.className = "cake-progress-step";
      if (index < active || step === 9) item.classList.add("complete");
      if (index === active && step < 9) item.classList.add("active");
      const marker = document.createElement("i");
      marker.textContent = index < active || step === 9 ? "✓" : String(index + 1);
      item.append(marker, document.createTextNode(label));
      if (index < steps.length - 1) {
        const line = document.createElement("span");
        line.className = `cake-progress-line${index < active || step === 9 ? " complete" : ""}`;
        items.push(item, line);
      } else {
        items.push(item);
      }
    });
    progress.replaceChildren(...items);
  }

  function renderCake() {
    const tiers = $("#preview-tiers");
    const top = frostingColors[recipe.frosting];
    tiers.replaceChildren(...Array.from({ length: recipe.layers }, (_, index) => {
      const tier = document.createElement("div");
      tier.className = "preview-tier";
      tier.style.width = `${210 - index * 46}px`;
      tier.style.height = `${42 - index * 4}px`;
      tier.style.bottom = `${23 + index * 37}px`;
      tier.style.setProperty("--sponge-color", spongeColors[recipe.sponge]);
      tier.style.setProperty("--icing-color", step >= 7 ? top.body : spongeColors[recipe.sponge]);
      if (step >= 7) tier.classList.add("iced");
      if (index === recipe.layers - 1 && step >= 9) {
        const age = document.createElement("span");
        age.className = "cake-age";
        age.textContent = "21";
        tier.append(age);
      }
      return tier;
    }));
    cake.classList.toggle("is-hidden", step < 6);
    cake.classList.toggle("finished", step >= 9);
    cake.classList.toggle("iced-cake", step >= 7);
    cake.setAttribute("aria-hidden", String(step < 6));
    const topTierTop = 210 - (23 + (recipe.layers - 1) * 37) - (42 - (recipe.layers - 1) * 4);
    $("#preview-toppings").style.top = `${Math.max(3, topTierTop - 12)}px`;
    const candles = $("#preview-candles");
    candles.style.top = `${Math.max(2, topTierTop - 35)}px`;
    const topTierWidth = 210 - (recipe.layers - 1) * 46;
    candles.replaceChildren(...(step >= 9 ? Array.from({ length: 3 }, (_, index) => {
      const candle = document.createElement("span");
      candle.className = "cake-candle";
      candle.style.left = `${(250 - topTierWidth) / 2 + topTierWidth * (0.3 + index * 0.2)}px`;
      candle.innerHTML = "<i></i>";
      return candle;
    }) : []));
    renderPlacedDecorations();
  }

  function renderPlacedDecorations() {
    const tray = $("#cake-decorations");
    tray.replaceChildren(...placedDecorations.map((decoration) => {
      const item = document.createElement("span");
      item.className = "placed-decoration";
      item.textContent = decoration.emoji;
      item.style.left = `${decoration.x}%`;
      item.style.top = `${decoration.y}%`;
      item.style.setProperty("--twirl", `${decoration.angle}deg`);
      return item;
    }));
  }

  function renderStation() {
    station.hidden = step >= 6;
    const views = [
      { icons: ["🥚", "🥚", "🥣"], caption: `${eggs} / 2 eggs cracked into our mixing bowl` },
      { icons: ["🌾", "🥣"], caption: flourAdded ? "Flour sifted into the bowl!" : "A little cloud of flour is next" },
      { icons: [...addedIngredients].map((item) => ({ sugar: "🍚", milk: "🥛", butter: "🧈" }[item])), caption: `${addedIngredients.size} / 3 delicious add-ins` },
      { icons: ["🥣", "🥄", "✨"], caption: "Whisk until the batter is silky smooth" },
      { icons: ["🥣", "↘", "🍰"], caption: "Pour every last bit into the cake pan" },
      { icons: ["🧁", "🔥", "⏲️"], caption: bakeSeconds > 0 ? `Oven time — ${bakeSeconds} seconds to go` : "Ding! Your plain cake is ready!" },
      { icons: ["🍰", "☁️", "✨"], caption: "Fresh from the oven — warm, plain sponge cake" },
      { icons: ["🍰", "🧁", "💗"], caption: `${frostingColors[recipe.frosting].name} coming right up` },
      { icons: ["🎀", "🍓", "🌸"], caption: "Tap anywhere on your cake to place a decoration" },
      { icons: ["🎂", "✨", "💗"], caption: "You made the sweetest birthday cake!" },
    ];
    const view = views[step];
    station.innerHTML = `
      <div class="station-visual" aria-hidden="true">
        ${view.icons.map((icon, index) => `<span class="station-ingredient ingredient-${index + 1}">${icon}</span>`).join("")}
      </div>
      <span class="station-caption">${view.caption}</span>
      ${step === 5 && busy ? `<div class="oven-progress"><span style="--bake-progress:${((7 - bakeSeconds) / 7) * 100}%"></span></div>` : ""}
    `;
  }

  function addKitchenFx(emoji) {
    const fx = document.createElement("span");
    fx.className = "kitchen-fx";
    fx.textContent = emoji;
    fx.style.left = `${35 + (eggs * 13 + addedIngredients.size * 11) % 36}%`;
    scene.append(fx);
    window.setTimeout(() => fx.remove(), 1000);
  }

  function renderControls() {
    let markup = "";
    if (step === 0) {
      markup = `
        <div class="cake-chef-note"><span>STEP 1 · CRACK THE EGGS</span><p>Tap each egg to crack it right into the bowl. Careful with the shells!</p></div>
        <div class="ingredient-tray egg-tray">${[0, 1].map((index) => `<button class="ingredient-button egg-button${index < eggs ? " used" : ""}" data-egg="${index}" ${index < eggs || busy ? "disabled" : ""}><span>${index < eggs ? "🥚" : "🥚"}</span><b>${index < eggs ? "Cracked!" : `Egg ${index + 1}`}</b><small>${index < eggs ? "into the bowl" : "tap to crack"}</small></button>`).join("")}</div>
        <div class="ingredient-counter"><span>${"🥚".repeat(eggs)}${"◦".repeat(2 - eggs)}</span><b>${eggs} of 2 eggs</b></div>`;
    } else if (step === 1) {
      markup = `
        <div class="cake-chef-note"><span>STEP 2 · ADD THE FLOUR</span><p>Sift the flour in gently. A tiny flour cloud is part of the fun.</p></div>
        <button class="big-ingredient-action flour-action" data-action="flour" ${busy ? "disabled" : ""}><span>🌾</span><b>${flourAdded ? "Flour added!" : "Sift in the flour"}</b><small>One big scoop for our birthday cake</small></button>
        ${flourAdded ? '<div class="recipe-success">✓ Flour is in the bowl</div>' : ""}`;
    } else if (step === 2) {
      const ingredients = [
        { id: "sugar", emoji: "🍚", name: "Sugar", detail: "a little sweetness" },
        { id: "milk", emoji: "🥛", name: "Milk", detail: "for a soft crumb" },
        { id: "butter", emoji: "🧈", name: "Butter", detail: "because yum" },
      ];
      markup = `
        <div class="cake-chef-note"><span>STEP 3 · THE GOOD STUFF</span><p>Add sugar, milk, and butter to make the batter lovely and soft.</p></div>
        <div class="ingredient-tray">${ingredients.map((item) => `<button class="ingredient-button${addedIngredients.has(item.id) ? " used" : ""}" data-ingredient="${item.id}" ${addedIngredients.has(item.id) || busy ? "disabled" : ""}><span>${item.emoji}</span><b>${addedIngredients.has(item.id) ? `${item.name} added!` : item.name}</b><small>${item.detail}</small></button>`).join("")}</div>
        <div class="ingredient-counter"><b>${addedIngredients.size} / 3 ingredients added</b></div>
        <button class="button button-primary cake-next" data-action="fold" ${addedIngredients.size < 3 || busy ? "disabled" : ""}>Everything’s in — let’s whisk <span>→</span></button>`;
    } else if (step === 3) {
      markup = `
        <div class="cake-chef-note"><span>STEP 4 · WHISK IT GOOD</span><p>Time to turn all those goodies into one smooth, fluffy batter.</p></div>
        <div class="mixing-bowl-card"><span>🥣</span><i>🥄</i><b>Our batter is ready to mix</b></div>
        <button class="button button-primary cake-next" data-action="mix" ${busy ? "disabled" : ""}>Whisk the batter! <span>🥄</span></button>`;
    } else if (step === 4) {
      markup = `
        <div class="cake-chef-note"><span>STEP 5 · INTO THE CAKE PAN</span><p>Pour the batter slowly and fill the pan just right.</p></div>
        <div class="mixing-bowl-card pan-card"><span>🥣</span><b>↘</b><span>🍰</span></div>
        <button class="button button-primary cake-next" data-action="pour" ${busy ? "disabled" : ""}>Pour into the pan <span>↘</span></button>`;
    } else if (step === 5) {
      markup = `
        <div class="cake-chef-note"><span>STEP 6 · OVEN TIME</span><p>Let the cake bake until it’s fluffy. We’ll count down together.</p></div>
        <div class="oven-card${busy ? " oven-on" : ""}"><span class="oven-knob">●</span><div class="oven-window"><span>${busy ? "🧁" : "🍰"}</span></div><b>${busy ? `${bakeSeconds}s` : "180°"}</b></div>
        <button class="button button-primary cake-next" data-action="bake" ${busy ? "disabled" : ""}>${busy ? `Baking… ${bakeSeconds}` : "Slide it in & bake"} <span>🔥</span></button>`;
    } else if (step === 6) {
      markup = `
        <div class="cake-chef-note"><span>STEP 7 · PICK YOUR LAYERS</span><p>Our plain sponge just came out! How tall should your birthday cake be?</p></div>
        <div class="layer-choices">${[1, 2, 3].map((count) => `<button class="layer-choice${recipe.layers === count ? " selected" : ""}" data-layers="${count}"><span>${"▰".repeat(count)}</span><b>${count} layer${count > 1 ? "s" : ""}</b></button>`).join("")}</div>
        <div class="sponge-choices">${[["strawberry", "🍓", "Strawberry"], ["chocolate", "🍫", "Chocolate"], ["mocha", "☕", "Mocha"]].map(([id, emoji, name]) => `<button class="sponge-choice${recipe.sponge === id ? " selected" : ""}" data-sponge="${id}">${emoji} ${name}</button>`).join("")}</div>
        <button class="button button-primary cake-next" data-action="layers">Stack these layers <span>→</span></button>`;
    } else if (step === 7) {
      const choices = [
        ["pink", "🍓", "Strawberry"],
        ["cream", "🍦", "Vanilla"],
        ["lavender", "💜", "Lavender"],
        ["chocolate", "🍫", "Chocolate"],
      ];
      markup = `
        <div class="cake-chef-note"><span>STEP 8 · FROSTING TIME</span><p>Choose your buttercream. The cake updates as you pick!</p></div>
        <div class="frosting-choices">${choices.map(([id, emoji, name]) => `<button class="frosting-choice${recipe.frosting === id ? " selected" : ""}" data-frosting="${id}"><i style="--swatch:${frostingColors[id].top}"></i><span>${emoji}</span><b>${name}</b></button>`).join("")}</div>
        <button class="button button-primary cake-next" data-action="frost">That’s my frosting <span>♡</span></button>`;
    } else if (step === 8) {
      markup = `
        <div class="cake-chef-note"><span>STEP 9 · DECORATE YOUR MASTERPIECE</span><p>Pick a decoration, then tap where you want it on the cake. Add as many as you like!</p></div>
        <div class="decoration-palette">${decorations.map((item) => `<button class="decoration-choice${selectedDecoration === item.emoji ? " selected" : ""}" data-decoration="${item.emoji}" aria-label="Choose ${item.aria}" title="${item.name}">${item.emoji}</button>`).join("")}</div>
        <div class="decorate-tip"><span>Selected:</span> ${selectedDecoration} <span>· tap the cake to place it</span></div>
        <div class="decorate-actions"><button class="mini-button" data-action="undo" ${placedDecorations.length ? "" : "disabled"}>Undo last</button><button class="mini-button" data-action="clear-decor" ${placedDecorations.length ? "" : "disabled"}>Clear decorations</button></div>
        <button class="button button-primary cake-next tada-button" data-action="tada">Ta-daaa! <span>✨</span></button>`;
    } else {
      markup = `
        <div class="cake-chef-note finished-note"><span>THE BIRTHDAY CAKE IS SERVED</span><p>You made this, baby. Every layer, every little decoration, all made with love. 💗</p></div>
        <button class="button button-primary" data-action="again">Bake another cake <span>🎂</span></button>`;
    }
    controls.innerHTML = markup;
    renderProgress();
  }

  function animateScene(animation, duration, message, onStart, onComplete) {
    if (busy) return;
    busy = true;
    renderControls();
    scene.classList.remove("egg-crack", "flour-pour", "ingredient-add", "mixing", "pan-pour", "oven-enter", "cake-rises", "frosting-swoosh", "placement", "final-reveal");
    void scene.offsetWidth;
    scene.classList.add(animation);
    status.textContent = message;
    onStart?.();
    window.setTimeout(() => scene.classList.remove(animation), duration);
    actionTimer = window.setTimeout(() => {
      busy = false;
      onComplete?.();
      renderControls();
      renderStation();
    }, duration);
  }

  function addConfetti() {
    const confetti = $("#cake-confetti");
    const pieces = ["✦", "♡", "✿", "·", "✨"];
    confetti.replaceChildren(...Array.from({ length: 28 }, (_, index) => {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.textContent = pieces[index % pieces.length];
      piece.style.setProperty("--x", `${(index * 47 + 13) % 100}%`);
      piece.style.setProperty("--delay", `${(index % 7) * 0.1}s`);
      piece.style.setProperty("--drift", `${(index % 2 ? 1 : -1) * (12 + index % 20)}px`);
      return piece;
    }));
    confetti.classList.remove("celebrate");
    void confetti.offsetWidth;
    confetti.classList.add("celebrate");
    window.setTimeout(() => confetti.replaceChildren(), 2400);
  }

  function putCakeInLetter() {
    const souvenir = cake.cloneNode(true);
    souvenir.removeAttribute("id");
    souvenir.querySelectorAll("[id]").forEach((item) => item.removeAttribute("id"));
    souvenir.classList.remove("is-hidden");
    souvenir.classList.add("cake-miniature");
    $("#letter-cake-art").replaceChildren(souvenir);
    $("#letter-cake-flavors").textContent =
      `${recipe.layers} ${recipe.layers === 1 ? "layer" : "layers"} · ${recipe.sponge[0].toUpperCase()}${recipe.sponge.slice(1)} sponge · ${frostingColors[recipe.frosting].name}`;
    $("#letter-cake").hidden = false;
  }

  function runOven() {
    if (busy) return;
    busy = true;
    bakeSeconds = 7;
    scene.classList.add("oven-enter");
    status.textContent = "Oven door closed. Let’s wait for that birthday cake… 🔥";
    renderControls();
    renderStation();
    bakeTimer = window.setInterval(() => {
      bakeSeconds -= 1;
      status.textContent = bakeSeconds > 0
        ? `Baking away… ${bakeSeconds} seconds left. Can you smell it? 🍰`
        : "Ding! Fresh cake coming right up! ✨";
      renderControls();
      renderStation();
      if (bakeSeconds <= 0) {
        window.clearInterval(bakeTimer);
        busy = false;
        step = 6;
        scene.classList.remove("oven-enter");
        scene.classList.add("cake-rises");
        cake.classList.remove("is-hidden");
        renderCake();
        status.textContent = "Ding! Your plain sponge is ready — look at it rise! 🎂";
        renderControls();
        renderStation();
      }
    }, 1000);
  }

  function finishCake() {
    step = 9;
    recipe.frosting = recipe.frosting || "pink";
    renderCake();
    scene.classList.remove("placement");
    scene.classList.add("final-reveal");
    status.textContent = "Ta-daaaa! You made the prettiest birthday cake, baby! 🎂💗";
    renderStation();
    renderControls();
    addConfetti();
    putCakeInLetter();
  }

  controls.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.hasAttribute("data-egg") && step === 0 && !busy) {
      const eggNumber = Number(button.dataset.egg);
      if (eggNumber !== eggs) return;
      eggs += 1;
      const lastEgg = eggs === 2;
      renderControls();
      animateScene(
        "egg-crack",
        650,
        lastEgg ? "Two perfect eggs in the bowl! 🥚🥣" : "Tap! The egg cracked right into the bowl! 🥚",
        () => addKitchenFx("🥚"),
        () => {
          if (lastEgg) {
            step = 1;
            status.textContent = "Next, sift in a little flour.";
          }
        },
      );
      return;
    }
    if (button.dataset.action === "flour" && step === 1 && !flourAdded) {
      flourAdded = true;
      renderControls();
      animateScene("flour-pour", 1000, "Flour snow! Sift it gently into the bowl. 🌾", () => addKitchenFx("🌾"), () => {
        step = 2;
        status.textContent = "Now add the sugar, milk, and butter.";
      });
      return;
    }
    if (button.dataset.ingredient && step === 2) {
      const ingredient = button.dataset.ingredient;
      const emoji = { sugar: "🍚", milk: "🥛", butter: "🧈" }[ingredient];
      addedIngredients.add(ingredient);
      animateScene("ingredient-add", 550, `${ingredient[0].toUpperCase()}${ingredient.slice(1)} added! This is going to be so yummy.`, () => addKitchenFx(emoji));
      renderControls();
      return;
    }
    if (button.dataset.action === "fold" && step === 2 && addedIngredients.size === 3) {
      step = 3;
      status.textContent = "Everything’s in. Let’s whisk it all together!";
      renderControls();
      renderStation();
      return;
    }
    if (button.dataset.action === "mix" && step === 3) {
      animateScene("mixing", 1700, "Whisking, whisking… watch the batter get silky smooth! 🥄", () => addKitchenFx("✨"), () => {
        step = 4;
        status.textContent = "Silky smooth! Pour the batter into your pan.";
      });
      return;
    }
    if (button.dataset.action === "pour" && step === 4) {
      animateScene("pan-pour", 1200, "Pouring the last swirl of batter into the pan…", () => addKitchenFx("🧁"), () => {
        step = 5;
        status.textContent = "Time to put our cake in the oven.";
      });
      return;
    }
    if (button.dataset.action === "bake" && step === 5) {
      runOven();
      return;
    }
    if (button.dataset.layers && step === 6) {
      recipe.layers = Number(button.dataset.layers);
      renderCake();
      renderControls();
      scene.classList.remove("cake-rises");
      scene.classList.add("cake-rises");
      return;
    }
    if (button.dataset.sponge && step === 6) {
      recipe.sponge = button.dataset.sponge;
      renderCake();
      renderControls();
      return;
    }
    if (button.dataset.action === "layers" && step === 6) {
      step = 7;
      status.textContent = "Now choose a frosting flavor for every layer.";
      renderCake();
      renderControls();
      renderStation();
      return;
    }
    if (button.dataset.frosting && step === 7) {
      recipe.frosting = button.dataset.frosting;
      renderCake();
      renderControls();
      scene.classList.remove("frosting-swoosh");
      void scene.offsetWidth;
      scene.classList.add("frosting-swoosh");
      status.textContent = `${frostingColors[recipe.frosting].name} — look at that silky frosting!`;
      return;
    }
    if (button.dataset.action === "frost" && step === 7) {
      step = 8;
      status.textContent = "Pick a decoration, then tap the cake to place it!";
      renderCake();
      renderControls();
      renderStation();
      return;
    }
    if (button.dataset.decoration && step === 8) {
      selectedDecoration = button.dataset.decoration;
      renderControls();
      return;
    }
    if (button.dataset.action === "undo" && step === 8) {
      placedDecorations.pop();
      renderCake();
      renderControls();
      return;
    }
    if (button.dataset.action === "clear-decor" && step === 8) {
      placedDecorations.length = 0;
      renderCake();
      renderControls();
      return;
    }
    if (button.dataset.action === "tada" && step === 8) {
      finishCake();
      return;
    }
    if (button.dataset.action === "again" && step === 9) {
      window.clearInterval(bakeTimer);
      window.clearTimeout(actionTimer);
      step = 0;
      eggs = 0;
      flourAdded = false;
      addedIngredients.clear();
      placedDecorations.length = 0;
      recipe.sponge = "strawberry";
      recipe.layers = 2;
      recipe.frosting = "pink";
      busy = false;
      scene.classList.remove("egg-crack", "flour-pour", "ingredient-add", "mixing", "pan-pour", "oven-enter", "cake-rises", "frosting-swoosh", "placement", "final-reveal");
      cake.classList.add("is-hidden");
      $("#letter-cake").hidden = true;
      $("#letter-cake-art").replaceChildren();
      status.textContent = "A fresh cake adventure! First, crack those eggs. 🥚";
      renderControls();
      renderStation();
      renderCake();
    }
  });

  cake.addEventListener("click", (event) => {
    if (step !== 8 || busy) return;
    const rect = cake.getBoundingClientRect();
    const decoration = decorations.find((item) => item.emoji === selectedDecoration);
    if (!decoration) return;
    placedDecorations.push({
      emoji: decoration.emoji,
      x: Math.max(5, Math.min(95, ((event.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(5, Math.min(88, ((event.clientY - rect.top) / rect.height) * 100)),
      angle: (placedDecorations.length % 2 ? -1 : 1) * (placedDecorations.length * 7 % 15),
    });
    renderPlacedDecorations();
    scene.classList.remove("placement");
    void scene.offsetWidth;
    scene.classList.add("placement");
    status.textContent = `${decoration.name} added! Pick another and keep decorating. 💗`;
    renderControls();
  });

  function renderAll() {
    renderControls();
    renderStation();
    renderCake();
  }

  renderAll();
}

let boardLastId = 0;
let boardCanvas;
let boardContext;
let drawing = false;
let activePath = [];
let currentMode = "doodle";
let selectedSticker = "";

function boardPosition(event) {
  const rect = boardCanvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
  };
}

function drawBoardEvent(type, payload) {
  const width = boardCanvas.width;
  const height = boardCanvas.height;
  if (type === "clear") {
    boardContext.clearRect(0, 0, width, height);
    return;
  }
  if (type === "stroke" && Array.isArray(payload.points)) {
    const points = payload.points;
    boardContext.strokeStyle = payload.color || "#e8799a";
    boardContext.lineWidth = Math.max(2, Number(payload.size) || 8);
    boardContext.lineCap = "round";
    boardContext.lineJoin = "round";
    boardContext.beginPath();
    points.forEach((point, index) => {
      const x = point.x * width;
      const y = point.y * height;
      if (index === 0) boardContext.moveTo(x, y);
      else boardContext.lineTo(x, y);
    });
    if (points.length === 1) boardContext.lineTo(points[0].x * width + .1, points[0].y * height + .1);
    boardContext.stroke();
  } else if (type === "stamp") {
    boardContext.font = `${Number(payload.size) || 36}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    boardContext.textAlign = "center";
    boardContext.textBaseline = "middle";
    boardContext.fillText(payload.sticker || "♡", payload.x * width, payload.y * height);
  } else if (type === "fill") {
    const cell = Number(payload.cell);
    if (!Number.isInteger(cell) || cell < 0 || cell > 11) return;
    const columns = 4;
    const rows = 3;
    const cellWidth = width / columns;
    const cellHeight = height / rows;
    const x = (cell % columns) * cellWidth;
    const y = Math.floor(cell / columns) * cellHeight;
    boardContext.globalAlpha = .38;
    boardContext.fillStyle = payload.color || "#e8799a";
    boardContext.fillRect(x + 2, y + 2, cellWidth - 4, cellHeight - 4);
    boardContext.globalAlpha = 1;
  }
}

async function sendBoardEvent(type, payload) {
  try {
    const response = await fetch("/api/board", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomCode: signupState.roomCode, role: signupState.role, type, payload }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not sync that board action.");
    pendingLocalEvents.add(data.id);
    $("#board-status").textContent = "Your little masterpiece is saved ♡";
  } catch (error) {
    $("#board-status").textContent = error.message;
  }
}

const pendingLocalEvents = new Set();

async function syncBoard() {
  if (!signupState.roomCode || !boardCanvas) return;
  try {
    const response = await fetch(`/api/board?room=${encodeURIComponent(signupState.roomCode)}&since=${boardLastId}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load your shared canvas.");
    data.events.forEach((item) => {
      if (!pendingLocalEvents.has(item.id)) drawBoardEvent(item.type, item.payload);
      pendingLocalEvents.delete(item.id);
      boardLastId = Math.max(boardLastId, item.id);
    });
    $("#board-status").textContent = "Shared between your two sign-ins ♡";
  } catch (error) {
    $("#board-status").textContent = error.message;
  }
}

function setupBoard() {
  if (boardCanvas) return;
  boardCanvas = $("#love-canvas");
  boardContext = boardCanvas.getContext("2d");
  const colorInput = $("#brush-color");
  const sizeInput = $("#brush-size");
  const modeButtons = $$(".mode-button");
  const canvasWrap = $(".canvas-wrap");
  const emojiTools = $("#emoji-tools");
  const paintGrid = $("#paint-grid");
  paintGrid.innerHTML = Array.from({ length: 12 }, (_, index) =>
    `<button class="paint-cell" type="button" data-cell="${index}" aria-label="Color patch ${index + 1}">${index + 1}</button>`
  ).join("");
  $$(".paint-cell", paintGrid).forEach((cellButton) => cellButton.addEventListener("click", () => {
    const payload = { cell: Number(cellButton.dataset.cell), color: colorInput.value };
    drawBoardEvent("fill", payload);
    sendBoardEvent("fill", payload);
  }));
  boardCanvas.addEventListener("pointerdown", (event) => {
    boardCanvas.setPointerCapture(event.pointerId);
    const point = boardPosition(event);
    if (currentMode === "paint") {
      const cell = Math.min(11, Math.floor(point.y * 3) * 4 + Math.floor(point.x * 4));
      drawBoardEvent("fill", { cell, color: colorInput.value });
      sendBoardEvent("fill", { cell, color: colorInput.value });
      return;
    }
    if (currentMode === "mood") {
      if (!selectedSticker) {
        $("#board-status").textContent = "Choose one of the cute stickers first ♡";
        return;
      }
      const payload = { x: point.x, y: point.y, sticker: selectedSticker, size: Number(sizeInput.value) * 3 };
      drawBoardEvent("stamp", payload);
      sendBoardEvent("stamp", payload);
      return;
    }
    drawing = true;
    activePath = [point];
    drawBoardEvent("stroke", { points: activePath, color: colorInput.value, size: Number(sizeInput.value) });
  });
  boardCanvas.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    const point = boardPosition(event);
    activePath.push(point);
    drawBoardEvent("stroke", { points: activePath, color: colorInput.value, size: Number(sizeInput.value) });
  });
  const finishStroke = () => {
    if (!drawing) return;
    drawing = false;
    sendBoardEvent("stroke", { points: activePath, color: colorInput.value, size: Number(sizeInput.value) });
    activePath = [];
  };
  boardCanvas.addEventListener("pointerup", finishStroke);
  boardCanvas.addEventListener("pointercancel", finishStroke);
  modeButtons.forEach((button) => button.addEventListener("click", () => {
    currentMode = button.dataset.mode;
    modeButtons.forEach((item) => item.classList.toggle("active", item === button));
    canvasWrap.classList.toggle("paint-mode", currentMode === "paint");
    paintGrid.hidden = currentMode !== "paint";
    $("#paint-hint").hidden = currentMode !== "paint";
    emojiTools.classList.toggle("mode-muted", currentMode !== "mood");
    $("#board-status").textContent = currentMode === "paint"
      ? "Tap a numbered patch to fill it ♡"
      : currentMode === "mood" ? "Choose a sticker, then add it to the board ♡" : "Draw a little something ♡";
  }));
  $$(".sticker").forEach((button) => button.addEventListener("click", () => {
    selectedSticker = button.dataset.sticker;
    currentMode = "mood";
    modeButtons.forEach((item) => item.classList.toggle("active", item.dataset.mode === "mood"));
    canvasWrap.classList.remove("paint-mode");
    paintGrid.hidden = true;
    $("#paint-hint").hidden = true;
    $$(".sticker").forEach((item) => item.classList.toggle("selected", item === button));
    $("#board-status").textContent = `Tap the canvas to place ${selectedSticker} ♡`;
  }));
  $("#clear-board").addEventListener("click", () => {
    drawBoardEvent("clear", {});
    sendBoardEvent("clear", {});
  });
  syncBoard();
  window.setInterval(syncBoard, 1300);
}

setupGames();
setupCake();
