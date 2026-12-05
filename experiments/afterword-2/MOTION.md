# HAIZ 下文 · 动效规范（Afterword II）

Every motion here answers one question: **where did this come from, and what changed?** If a motion answers neither, it is cut. The liquid dock, the sidebar and the page transitions are protected. They are not redefined here. Everything below sits inside them.

## 1. What the reference video teaches

The reference video is 1000111036.mp4. It was not found this round, so the frames come from the earlier round, in `/mnt/project-files/afterword/reference-video/`. I broke it down by trigger, path, speed, layering and end state:

| Moment | Trigger | Path | Speed and curve | Layers | End state |
|---|---|---|---|---|---|
| Iris reveal (sheet1, frames 41–100) | The scene enters | A blurred disc grows from one point until it fills the frame | Slow start, fast middle, long settle (about 1 s) | Blur and scale move together; the content is already in place inside the disc | A sharp, still scene |
| Digit roll (digits.png) | Arrival of a value | Each column turns on its own, with motion blur, in the direction the value changes | Columns are staggered; all land together | The number, then its label, then the sparkline | Exact value with tabular figures |

What we took:
- The reveal has an **origin**. Nothing appears from nowhere.
- Digits **turn** because they are counters, and they **land together**.
- The roll happens **once**, when the value arrives, not on every tick.

What we left out:
- The dashboard look: glass cards, gradients, and the "$42,500" hero number.
- Rolling numbers on stats that never change.
- Blur used as decoration.

## 2. Motion by meaning

| Meaning | Where | Motion | Duration and curve | Reduced motion |
|---|---|---|---|---|
| **Opening an object** (letter) | Today envelope → ritual; 信箱 envelope → ritual | `clip-path` grows from the envelope's own rectangle to the full screen. The desk is already there inside the clip, as in the iris. | 460 ms, `cubic-bezier(.32,.72,0,1)` | 200 ms fade |
| **Putting an object back** | Ritual X, Escape, 好 | The clip shrinks to wherever the envelope is now. If the envelope is gone, the ritual fades instead. | 300 ms, same curve | Fade |
| **A value arriving** | Today countdown (only when urgent) | `Roll arrive`: digits count up into place. | 720 ms + 14 ms per step | Digits are set directly |
| **A value changing** | Countdown minute ticks; focus timer | `Roll`: each column turns the short way, in the direction the number moved: down for a countdown, up for a count-up. | `min(460, 170 + 32 × steps)` ms | Set directly |
| **A value that changes every second** | Focus timer while it runs | `Roll quiet`: digits are set with no travel. Animating every second is noise. | 0 | 0 |
| **Finishing something** | Check circle | The fill scales from the centre, then the tick draws; a short "beat" on the row. | 420 ms + 360 ms | No scale; colour only |
| **Pressing** | Primary buttons | `scale(.96)` on `:active` | 120 ms | None |
| **Disclosure** | `<details>`, 更多 | The chevron rotates. The content is not animated: height animation is layout thrash. | 200 ms | None |

## 3. Rules

1. **Big numerals only when urgent, and only for minute-precision times.**
   - A lesson ends in 5 minutes or less, or starts in 15 minutes or less.
   - An event starts in 15 minutes or less.
   - A deadline within 60 minutes is said inline, at reading size ("还有 40 分钟"), not as a hero number.
   - A date-only time is never counted down. `urgency()` returns null when `exact` is false.
2. **Direction comes from the number, not the digit.** `turnTarget(from, to, down)` takes the short path within one decade, in the direction the whole value moved. 10 → 9 turns the ones column 0 → 9 **downwards**. The old build wrapped upwards through 1–8.
3. **An interrupted turn starts from where the digit visibly is.** The strip reads the computed transform, re-centres within its 30-digit window, and continues from there. No jumps.
4. **Animate only transform, opacity and clip-path.** Never width, height or top.
5. **One clock.** Every motion uses the shared clock in `kernel/motion`, which sleeps when nothing is moving, so performance work from earlier rounds is kept.
6. **Reduced motion is a full alternative, not a cut-down one.** Each row in the table has its own reduced version, and the app's intensity slider at 0 matches the system setting.

## 4. Sources (read-only, pinned)

These are summarised in `PRINCIPLES.md`:
- Emil Kowalski, emilkowalski/skills: ease-out for entrances, under 300 ms for UI, interruptible motion.
- Jakub Krehel, jakubkrehel/skills: origin-aware motion, tabular numerals.
- Vercel agent-skills, web-interface-guidelines: `prefers-reduced-motion`, animate only compositor-friendly properties, honour the user's intensity.
