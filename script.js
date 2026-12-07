import { FilesetResolver, HandLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const WINNING_SCORE = 5;

const elements = {
  camera: document.querySelector("#camera"),
  cameraButton: document.querySelector("#camera-button"),
  cameraHint: document.querySelector("#camera-hint"),
  cameraPlaceholder: document.querySelector("#camera-placeholder"),
  cameraStatus: document.querySelector("#camera-status"),
  computerScore: document.querySelector("#computer-score"),
  gestureChip: document.querySelector("#gesture-chip"),
  gestureLabel: document.querySelector("#gesture-label"),
  playButton: document.querySelector("#play-button"),
  playButtonLabel: document.querySelector("#play-button-label"),
  playerScore: document.querySelector("#player-score"),
  resetButton: document.querySelector("#reset-button"),
  result: document.querySelector("#round-result"),
  resultCopy: document.querySelector("#result-copy"),
  resultTitle: document.querySelector("#result-title"),
  roundCount: document.querySelector("#round-count"),
  moveCards: {
    rock: document.querySelector("#rock-card"),
    paper: document.querySelector("#paper-card"),
    scissors: document.querySelector("#scissors-card"),
  },
};

const moves = ["rock", "paper", "scissors"];
const moveNames = { rock: "Rock", paper: "Paper", scissors: "Scissors" };
let handLandmarker;
let cameraStream;
let animationFrame;
let latestGesture = null;
let stableGesture = null;
let gestureFrames = 0;
let playerScore = 0;
let computerScore = 0;
let roundNumber = 0;
let isGameOver = false;

function setCameraStatus(isOn, message) {
  elements.cameraStatus.classList.toggle("is-on", isOn);
  elements.cameraStatus.innerHTML = `<span class="status-dot"></span> ${message}`;
}

function setButtonState(label, disabled) {
  elements.playButtonLabel.textContent = label;
  elements.playButton.disabled = disabled;
}

function clearMoveHighlights() {
  Object.values(elements.moveCards).forEach((card) => {
    card.classList.remove("is-selected", "is-computer");
  });
}

function classifyGesture(landmarks) {
  const fingerIsUp = (tip, pip) => landmarks[tip].y < landmarks[pip].y;
  const indexUp = fingerIsUp(8, 6);
  const middleUp = fingerIsUp(12, 10);
  const ringUp = fingerIsUp(16, 14);
  const pinkyUp = fingerIsUp(20, 18);
  const raisedCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

  if (raisedCount === 0) return "rock";
  if (raisedCount === 4) return "paper";
  if (indexUp && middleUp && !ringUp && !pinkyUp) return "scissors";
  return null;
}

function updateGesture(gesture) {
  if (!gesture) {
    stableGesture = null;
    gestureFrames = 0;
    latestGesture = null;
    elements.gestureChip.hidden = true;
    if (!isGameOver) setButtonState("Show a clear gesture", true);
    return;
  }

  if (gesture === latestGesture) {
    gestureFrames += 1;
  } else {
    latestGesture = gesture;
    gestureFrames = 1;
    stableGesture = null;
  }

  if (gestureFrames >= 5) stableGesture = gesture;
  elements.gestureChip.hidden = false;
  elements.gestureLabel.textContent = stableGesture
    ? `${moveNames[stableGesture]} detected`
    : "Reading your hand…";

  if (!isGameOver) {
    setButtonState(stableGesture ? `Play ${moveNames[stableGesture]}` : "Hold your gesture steady", !stableGesture);
  }
}

function detectFrame() {
  if (!handLandmarker || !cameraStream || elements.camera.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    animationFrame = requestAnimationFrame(detectFrame);
    return;
  }

  const result = handLandmarker.detectForVideo(elements.camera, performance.now());
  const gesture = result.landmarks?.[0] ? classifyGesture(result.landmarks[0]) : null;
  updateGesture(gesture);
  animationFrame = requestAnimationFrame(detectFrame);
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access requires a modern browser on HTTPS or localhost.");
  }

  elements.cameraButton.disabled = true;
  elements.cameraButton.textContent = "Loading hand detection…";
  elements.cameraHint.textContent = "Loading the hand detector and requesting camera access…";

  try {
    if (!handLandmarker) {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 1,
      });
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    elements.camera.srcObject = cameraStream;
    await elements.camera.play();
    elements.camera.classList.add("is-visible");
    elements.cameraPlaceholder.hidden = true;
    elements.cameraButton.textContent = "Turn camera off";
    elements.cameraButton.disabled = false;
    elements.cameraButton.classList.add("is-camera-on");
    elements.cameraHint.textContent = "Center your hand and hold a gesture steady.";
    setCameraStatus(true, "CAMERA ON");
    elements.playButton.disabled = true;
    elements.playButtonLabel.textContent = "Show a hand gesture";
    animationFrame = requestAnimationFrame(detectFrame);
  } catch (error) {
    stopCamera();
    elements.cameraButton.disabled = false;
    elements.cameraButton.textContent = "Enable camera";
    elements.cameraHint.textContent = error.message || "Could not start the camera. Check browser permissions and try again.";
    throw error;
  }
}

function stopCamera() {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
  elements.camera.srcObject = null;
  elements.camera.classList.remove("is-visible");
  elements.cameraPlaceholder.hidden = false;
  elements.cameraButton.textContent = "Enable camera";
  elements.cameraButton.classList.remove("is-camera-on");
  elements.cameraHint.textContent = "Your video stays on this device.";
  elements.gestureChip.hidden = true;
  stableGesture = null;
  latestGesture = null;
  gestureFrames = 0;
  setCameraStatus(false, "CAMERA OFF");
  setButtonState("Waiting for camera", true);
}

function getOutcome(playerMove, computerMove) {
  if (playerMove === computerMove) return "tie";
  const playerWins =
    (playerMove === "rock" && computerMove === "scissors") ||
    (playerMove === "paper" && computerMove === "rock") ||
    (playerMove === "scissors" && computerMove === "paper");
  return playerWins ? "win" : "lose";
}

function playRound() {
  if (!stableGesture || isGameOver) return;

  const playerMove = stableGesture;
  const computerMove = moves[Math.floor(Math.random() * moves.length)];
  const outcome = getOutcome(playerMove, computerMove);
  roundNumber += 1;

  if (outcome === "win") playerScore += 1;
  if (outcome === "lose") computerScore += 1;

  elements.playerScore.textContent = playerScore;
  elements.computerScore.textContent = computerScore;
  elements.roundCount.textContent = `ROUND ${String(roundNumber).padStart(2, "0")}`;
  clearMoveHighlights();
  elements.moveCards[playerMove].classList.add("is-selected");
  elements.moveCards[computerMove].classList.add("is-computer");
  elements.result.dataset.outcome = outcome;

  if (outcome === "tie") {
    elements.resultTitle.textContent = "It's a tie!";
    elements.resultCopy.textContent = `You both played ${moveNames[playerMove].toLowerCase()}. Go again.`;
  } else if (outcome === "win") {
    elements.resultTitle.textContent = "You win this round!";
    elements.resultCopy.textContent = `${moveNames[playerMove]} beats ${moveNames[computerMove].toLowerCase()}. Nice one.`;
  } else {
    elements.resultTitle.textContent = "Computer wins this round";
    elements.resultCopy.textContent = `${moveNames[computerMove]} beats ${moveNames[playerMove].toLowerCase()}. You'll get the next one.`;
  }

  if (playerScore === WINNING_SCORE || computerScore === WINNING_SCORE) {
    isGameOver = true;
    elements.resultTitle.textContent = playerScore === WINNING_SCORE ? "You won the game!" : "Computer won the game";
    elements.resultCopy.textContent = "First to five takes it. Reset the score to play again.";
    setButtonState("Game over — reset to play again", true);
  } else {
    setButtonState(`Play ${moveNames[stableGesture]}`, false);
  }
}

function resetGame() {
  playerScore = 0;
  computerScore = 0;
  roundNumber = 0;
  isGameOver = false;
  elements.playerScore.textContent = "0";
  elements.computerScore.textContent = "0";
  elements.roundCount.textContent = "ROUND 01";
  elements.result.removeAttribute("data-outcome");
  elements.resultTitle.textContent = "Your move is up";
  elements.resultCopy.textContent = cameraStream
    ? "Show a gesture and play when you're ready."
    : "Enable your camera, then show a gesture to play.";
  clearMoveHighlights();
  setButtonState(
    stableGesture ? `Play ${moveNames[stableGesture]}` : cameraStream ? "Show a clear gesture" : "Waiting for camera",
    !stableGesture,
  );
}

elements.cameraButton.addEventListener("click", () => {
  if (cameraStream) {
    stopCamera();
    return;
  }

  startCamera().catch((error) => {
    console.error("Unable to start hand-gesture camera:", error);
  });
});
elements.playButton.addEventListener("click", playRound);
elements.resetButton.addEventListener("click", resetGame);
