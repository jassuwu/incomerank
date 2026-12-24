# /// script
# dependencies = ["numpy", "scipy", "matplotlib"]
# ///
"""Nobody here can hear, so look and count instead.

  uv run scripts/sound/measure.py <evening-19.6.wav> [picture.png]

Reads the WAV and the .json next to it (both from render.ts). Prints loudness, true
peak, spectral balance against published speech, how much the crowd's level moves at
the speed of syllables, how lumpy it is, and how fast rooms die. Draws the spectrogram.
"""
import json, re, subprocess, sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

path = sys.argv[1]
info = json.load(open(path[:-4] + ".json"))
sr, x = wavfile.read(path)
x = x.astype(np.float64) / (2**31 if x.dtype == np.int32 else 2**15)
marks = {m["label"]: m["t"] for m in info["marks"]}
db = lambda p: 10 * np.log10(np.maximum(p, 1e-14))

# ── loudness: ffmpeg's EBU R128 meter
err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
rows = np.array([[float(a), float(m), float(s)] for a, m, s in re.findall(r"t:\s*([\d.]+)\s+TARGET.*?M:\s*(-?[\d.]+|-inf|nan)\s+S:\s*(-?[\d.]+|-inf|nan)", err)])
tail = err[err.rfind("Summary:"):]
num = lambda k: float(re.search(k + r":\s+(-?[\d.]+)", tail).group(1))
I, LRA, TP = num("I"), num("LRA"), num("Peak")
print(f"integrated {I} LUFS   range {LRA} LU   true peak {TP} dBTP   sample peak {20*np.log10(np.abs(x).max()):.2f} dBFS")
t, M = rows[:, 0], rows[:, 1]
jump = max((M[i + 3] - max(M[i], -45), t[i]) for i in range(12, len(M) - 3))
print(f"biggest rise in loudness over 0.3 s, once it has started and above -45 LUFS: {jump[0]:.1f} LU at {jump[1]:.1f}s")

# ── the parts of the visit
kind, guess = info.get("kind", "evening"), marks.get("past your guess")
A = marks.get("your floor", 99)
if kind == "fall":
    F, G, H = marks["letting go"], marks["the grass"], marks["hi"]; at = lambda k: marks.get(k, G)
    parts = [("the note from home", 0.2, F), ("letting go", F, F + 1.6), ("the dark", F + 1.6, at("air") - 0.2), ("jet stream", at("jet stream") - 0.4, at("jet stream") + 0.4), ("voices coming back", at("jet stream") + 0.6, at("your height") - 0.4),
             ("through the crowd", G - 3.5, G - 0.6), ("the grass, hushed", G + 0.6, H), ("hi", H, H + 0.7), ("everybody, 0 to 2 s", H + 1.05, H + 3), ("everybody, 2 to 6 s", H + 3, H + 7), ("all of them", H + 8.5, H + 11.9)]
elif kind == "hold":
    U, N = marks["light up"], marks["light down"]; parts = [("before", 0.2, U), ("first second", U, U + 1), ("rest of it", U + 1, N), ("after", N + 1.5, N + 4.9)]
elif kind == "rush":
    O, B, U, T, K, E = (marks[k] for k in ("going on", "the whole of it", "you turn your back on it", "the last ten thousand", "the moon", "the car"))
    parts = [("before", 0.1, O), ("leaving", O, B), ("the whole of it, still", B + 0.8, U), ("up", U + 0.3, T - 0.3), ("thousands", T, T + 1), ("hundreds", T + 1.2, T + 2.8), ("dozens", T + 3.3, T + 4.6), ("a few", T + 4.8, T + 5.7), ("nobody", K - 1, K - 0.65), ("the moon", K - 0.3, K + 0.4), ("the car", K + 1.6, E), ("blood", E + 1.5, E + 4.5), ("home", E + 6, E + 8.8)]
elif kind in ("answer", "hello"):
    H, U, N = marks["hi"], marks["you say it back"], marks["your light comes down"]; end = info["seconds"]
    parts = [("before", 0.1, H), ("hi", H + 0.2, H + 1.4), ("the wait", H + 3, U), ("you, 0 to 0.5 s", U, U + 0.5), ("the near ones, to 2 s", U + 0.5, U + 2), ("2 to 4 s", U + 2, U + 4), ("4 to 6 s", U + 4, U + 6), ("6 to 8 s", U + 6, U + 8), ("8 to 10 s", U + 8, U + 10), ("10 to 12 s", U + 10, U + 12), ("settled", U + 12, N), ("light down, to 3 s", N, N + 3), ("light down, to 6 s", N + 3, N + 6), ("after", N + 6, end - 0.1)]
else:
  D, O, E = marks["looking down"], marks["going on"], marks["the top"]
  parts = [("the crowd", 0.8, 3.2), ("first half of the ride", 3.6, (A + 3.4) / 2), ("slowing down", A - 3, A - 0.1), ("breath held", A + 0.45, A + 0.7), ("the hush", A + 2.6, A + 6),
         ("looking down", D + 1, D + 5.5), ("going on, 4 to 8 s", O + 4, O + 8), ("going on, 9 to 13 s", O + 9, O + 13), ("past the edge of space", O + 16.5, E - 0.3), ("blood", E + 2, E + 5), ("home", E + 7, E + 9.5)]
if kind == "evening" and guess: parts.insert(2, ("passing the guess", guess - 0.2, guess + 0.8))
print(f"\n{'':26}{'LUFS':>7}{'crest dB':>9}{'centroid':>9}{'<250':>6}{'250-2k':>7}{'2k-6k':>6}{'>6k':>6}   width")
for name, a, b in parts:
    s = x[int(a * sr):int(b * sr)]
    if len(s) < 4096: continue
    m = s.mean(1); f, p = signal.welch(m, sr, nperseg=4096)
    tot = p.sum() or 1; band = lambda lo, hi: 100 * p[(f >= lo) & (f < hi)].sum() / tot
    sel = M[(t >= a + 0.2) & (t <= b + 0.2)]
    l = 10 * np.log10(np.mean(10 ** (sel / 10))) if len(sel) else float("nan")
    mid, side = m, (s[:, 0] - s[:, 1]) / 2
    print(f"{name:26}{l:7.1f}{20*np.log10(np.abs(m).max()/np.sqrt((m**2).mean())):9.1f}{(f*p).sum()/tot:9.0f}{band(0,250):6.0f}{band(250,2000):7.0f}{band(2000,6000):6.0f}{band(6000,24000):6.0f}   {db((side**2).mean()) - db((mid**2).mean()):.1f} dB side/mid")

# ── clicks: a step has far more over 9 kHz in a few samples than what's round it
hp = signal.sosfilt(signal.butter(4, 9000, "high", fs=sr, output="sos"), x.mean(1)); n = 96; e = np.sqrt((hp[:len(hp) // n * n].reshape(-1, n) ** 2).mean(1))
bg = np.array([max(e[max(0, i - 4)], e[min(len(e) - 1, i + 4)]) for i in range(len(e))]) + 1e-5; k = np.argsort(e / bg)[::-1][:4] # a consonant is still there 8 ms either side of itself, a click isn't
print("\nsharpest edges over 9 kHz (2 ms): " + "  ".join(f"{i * n / sr:.2f}s {db(e[i] ** 2):.0f} dBFS, {20 * np.log10(e[i] / bg[i]):.0f} over what's round it" for i in k))

# ── against people talking: Byrne et al. 1994, long-term average speech, third octaves
FC = [125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000]
BYRNE = [57.7, 56.8, 60.2, 60.3, 59.0, 62.1, 62.1, 60.5, 56.8, 53.7, 53.0, 52.0, 48.7, 48.1, 46.8, 45.6, 44.5, 44.3, 43.7]
def thirds(s):
    f, p = signal.welch(s, sr, nperseg=8192)
    return np.array([db(p[(f >= c * 2 ** (-1 / 6)) & (f < c * 2 ** (1 / 6))].sum()) for c in FC])
def moving(s, lo=0.5, hi=16):
    """Modulation spectrum of the 300-4000 Hz envelope, in octave bands of modulation rate."""
    b = signal.sosfiltfilt(signal.butter(4, [300, 4000], "band", fs=sr, output="sos"), s)
    e = signal.resample_poly(np.abs(signal.hilbert(b)) ** 2, 1, sr // 200); e = np.maximum(e, 0) ** 0.5; e /= e.mean()
    f, p = signal.welch(e - 1, 200, nperseg=min(len(e), 800))
    rates = [0.5, 1, 2, 4, 8, 16, 32]
    return rates, [np.sqrt(p[(f >= r / 2**0.5) & (f < r * 2**0.5)].sum() * (f[1] - f[0]) * 2) for r in rates]
s = x[int(0.8 * sr):int(min(A, 15, len(x) / sr) * sr)].mean(1) if kind != "fall" else x[int((marks["the grass"] - 3.5) * sr):int((marks["the grass"] - 0.6) * sr)].mean(1)
mine = thirds(s); ref = np.array(BYRNE); off = np.mean(mine[3:14] - ref[3:14]); d = mine - off - ref
print("\nthird octaves minus published speech (dB), levels matched over 250 Hz-2.5 kHz")
print("  " + "".join(f"{c:>6}" for c in FC)); print("  " + "".join(f"{v:6.1f}" for v in d)); print(f"  rms difference {np.sqrt((d[2:]**2).mean()):.1f} dB from 200 Hz up")
if len(s) > sr: r, m = moving(s); print("level moving, by speed (Hz): " + "  ".join(f"{a}:{b:.2f}" for a, b in zip(r, m)))

if len(sys.argv) > 2 and sys.argv[2].endswith(".png"):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(3, 1, figsize=(19, 11), sharex=True, gridspec_kw={"height_ratios": [5, 1.7, 2.2]})
    m = x.mean(1); f, tt, S = signal.stft(m, sr, nperseg=4096, noverlap=4096 - 1024); P = db(np.abs(S) ** 2)
    fy = np.geomspace(40, 16000, 420); Pi = np.array([np.interp(fy, f, P[:, i]) for i in range(P.shape[1])]).T
    ax[0].pcolormesh(tt, fy, Pi, cmap="magma", vmin=-105, vmax=-35, shading="auto", rasterized=True); ax[0].set_yscale("log"); ax[0].set_ylim(40, 16000)
    ax[0].set_yticks([55, 110, 220, 440, 880, 1760, 3520, 7040, 14080]); ax[0].set_yticklabels([r"\$" + k for k in ["0.10 a day", "1", "10", "100", "1,000", "10,000", "100,000", "1m", "10m"]])
    ax[0].minorticks_off(); lg = info["log"]; ax[0].plot([r["t"] for r in lg], [110 * 2 ** np.log10(r["daily"]) for r in lg], color="w", lw=1, ls=":", alpha=.7)
    ax[0].set_title({"fall": "incomerank, falling back in", "hold": "incomerank, holding your light up", "rush": "incomerank, the way out", "answer": "incomerank, saying hi back", "hello": "incomerank, saying hi back without ever having left", "evening": "incomerank, the sound of one visit"}[kind] + f": \\${info['daily']} a day" + (f", guessed \\${info['guess']}" if kind == "evening" else "") + ".  Dotted: where you are. Left axis: the note each income hums.", loc="left")
    ax[1].plot(t - 0.2, M, color="#b3402a", lw=1.2); ax[1].set_ylim(-62, -10); ax[1].set_ylabel("LUFS (0.4 s)"); ax[1].grid(alpha=.25)
    cols = plt.cm.tab10(np.arange(9))
    for i, n in enumerate(info["parts"]): ax[2].plot([r["t"] for r in lg], [r["parts"][i] for r in lg], label=n, color=cols[i], lw=1.1)
    ax[2].set_ylim(-75, -12); ax[2].set_ylabel("each part, dB"); ax[2].legend(ncol=9, fontsize=8, loc="upper center"); ax[2].grid(alpha=.25); ax[2].set_xlabel("seconds")
    for i, k in enumerate(info["marks"]):
        for a in ax: a.axvline(k["t"], color="w" if a is ax[0] else "k", lw=.7, alpha=.5)
        ax[0].text(k["t"] + .1, 0.97 - 0.05 * (i % 9), k["label"], color="w", fontsize=9, transform=ax[0].get_xaxis_transform(), va="top")
    ax[0].set_xlim(0, info["seconds"]); fig.tight_layout(); fig.savefig(sys.argv[2], dpi=80)
