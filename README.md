# Reef Builders

A cute, side-on colony game about healing a damaged coral reef. You program a crew of little
diver bots, work alongside reef animals whose habits you can read but not change, and nurse a
dying lagoon back to health: plant coral, clear ghost nets, keep the water clean, and bring life
back.

## Playing

- **Click a bot** to open its program. Programs run top to bottom from **Start**; every **End**
  starts the bot over. **If** blocks check one thing and go down their **Yes** or **No** line.
  Lines only run down or across, so loops are never drawn: they are implied by End.
- **Bots find their own way.** Steps name what to do ("Pick up coral fragment", "Plant fragment"),
  and the bot goes to the nearest one in its work zone.
- **A step that can't be done yet keeps trying**, so the bot waits there. Waiting drains its
  battery. A crowd waiting on one thing (see **Waiting now**) points straight at a bottleneck.
- **Flat bots** need a fresh battery: send a bot with a **Rescue** step, or carry one over
  yourself with the **Hand**.
- **Your hand can do anything a bot can**: pick up, drop off, plant, harvest, scare urchins.
- **Click an animal** to read its fixed state machine and plan around it.
- **Harvest gently.** Coral regrows its limestone fastest at about half its stock. Take more and
  the coral is cut back, recovering once harvesting eases off.

Keys: `1`-`0` and `-` pick tools, arrow keys or WASD pan, mouse wheel zooms, space pauses,
`.` steps one tick, Esc goes back to Select.

## Running

```
npm install
npm run dev        # http://localhost:5172
npm test           # simulation unit tests
npm run typecheck
npm run build
npm run test:e2e   # browser tests (first run: npm run test:e2e:update to make baselines)
npm run lines      # game code size: TypeScript in src/, no blank or comment lines
```

Any moment can be opened by URL: `?seed=1&tick=900&speed=0&select=bot:28&overlay=murk`.
Add `still=1` to freeze animation for screenshots. The simulation is deterministic: the same
seed and the same commands always give the same lagoon.

## Layout

- `src/sim/`: the simulation, with no browser code. Integers only, a seeded random stream stored
  on the World, a fixed tick order.
- `src/ui/`: canvas drawing, the program editor and the panels. It only reads the World and sends
  commands; it never changes the simulation directly.

## License

Proprietary: copyright Rabid Troll Studios LLC, all rights reserved. The Software may be used to
train and evaluate machine learning models and included in training datasets; see `LICENSE` for the
exact terms.
