# DARKONOID

A neon block breaker for one or two players, written in plain HTML, CSS and JavaScript. No dependencies, no build step.

## Run

Unzip the archive and open `index.html` in a modern browser. Keep the three game files in the same folder.

| File | Content |
|---|---|
| `index.html` | Page structure and menus |
| `style.css` | Layout and visual style |
| `script.js` | Game logic, rendering, input and sound |

## Game modes

Choose **1 PLAYER** or **2 PLAYERS** in the menu. Two-player mode is simultaneous co-op: score and lives are shared, each player starts with a ball, and the paddles can cross (player 2 passes behind player 1).

## Controls

| Action | Player 1 | Player 2 | Gamepad |
|---|---|---|---|
| Move left / right | A / D (Q / D on AZERTY) | Left / Right arrows | Left stick or D-pad |
| Move up / down (V bonus) | W / S (Z / S on AZERTY) | Up / Down arrows | Left stick or D-pad |
| Launch / fire | Space | Enter | A, B, X, Y, RB or RT |

In one-player mode the arrow keys and Enter also control the paddle. Mouse and touch move player 1; click or tap to launch or fire.

- **P** or **Esc**: pause (gamepad: Start)
- **M**: mute (gamepad: Select)
- Menu: left / right to choose, then Space, Enter or A

Gamepads: press a button so the browser detects the pad. In two-player mode, each player uses one pad. Button numbering on generic USB pads may differ.

## Rules

- You start with 3 lives (6 at most). A life is lost when no ball is left.
- A level is cleared when every destructible brick is gone, for a bonus of 500 × level number.
- Silver bricks take 2 or 3 hits. Gold bricks cannot be broken, except that nothing stops the red ball from passing through them.
- There are 5 layouts. They then repeat, with tougher silver bricks. Ball speed rises with the level, up to a limit.
- The high score is saved in the browser.

## Capsules

Bonuses are worth 150 points. Maluses are worth none.

| Letter | Effect |
|---|---|
| E | Wider paddle (14 s) |
| C | Catch the ball and relaunch it |
| D | Multi-ball: lost balls are replaced, keeping at least 3, until the level ends |
| L | Laser cannons (14 s) |
| S | Slower balls |
| P | Extra life |
| V | Paddle can also move vertically (14 s) |
| R | Red ball goes through all bricks, gold included (10 s) |
| 8 | One ball bursts into 8 |
| T | Snake tail that bounces balls and destroys enemies (14 s) |
| G | Bigger balls, 4 sizes, until a life is lost or the level ends |
| N | **Malus:** narrower paddle (14 s) |
| F | **Malus:** balls on screen move faster |

## Enemies

Up to 3 enemies enter through two gates at the top. Destroy them with balls, paddles, tails or lasers for 200 points each.

- **Pink ghost**: passes through bricks
- **Green square**: bounces off bricks
- **Orange triangle**: bounces off bricks
