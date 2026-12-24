# the scene

One small planet at dusk, 250 m from its middle to the grass. Everyone alive is over it,
and each figure hangs as many metres up as it has dollars a day.

**What a stranger should understand in ten seconds:** everyone alive is in here, each at their
own height, and I just went past nearly all of them.

`bun src/ride/bake/native.ts <out dir> 1280x800 19.6:snap0.9 19.6:here1 …` draws any moment of it without a browser.
What moments there are is at the top of that file.

## Who does what

- `index.ts` is the door: `openRide(canvas, options)`, as docs/the-ride.md has it. The only file to import.
- `scene.ts` is the canvas and the clock. `director.ts` decides what happens next, `path.ts` is where the eye goes.
  Neither knows about a canvas, so `tests/ride.test.ts` runs whole evenings in milliseconds.
- `seating.ts` is where everybody is (`world.ts` hands it the data), `render.ts` and `shaders.ts` are what that looks like.
- `gather.ts` seats them and fetches what they look like, in `crowd.worker.ts` if there can be one.
- `gently.ts` spreads long work over many pictures, a few milliseconds in each.
- `near.ts` picks who gets a body and how finely, by how many pixels tall they come out. It is off to the side
  so `tests/ride-budget.test.ts` can ask what a picture would cost without a GPU.
- `pictures.ts` is everybody a little further off: a likeness on two triangles. See "Whoever is a little way off".
- `people.bin`, `people-fine.bin` and `people.json` are who they are, made by `bake/`. The first is all it takes to begin.
  The fine one comes after the first picture and is only for whoever is a few metres away.
- `tail.ts` is the last ten thousand people, one light each: how high, where over the planet, and how a light looks that goes by.
  Nothing for it is downloaded.
- `company.ts` is who can sit with whom, `wear.ts` what they put on, `frame.ts` which way they are turned, and how they turn to you.
- `unpack.ts` reads all of those files and `bake/pack.ts` writes them. Neither knows who is in there.

## What is true, and what is chosen

- Height is `figureIncomes()` from `crowd.ts`, in metres, and nothing touches it. No log axis.
- All 814,181 are placed, once each. None are sampled out. Far away a figure is drawn as a small
  head-and-back shape, further away only as its light. It is the same light it was holding up close.
- From about a kilometre and a half up there are more lights on the ball than there are pixels to put them in. From there on
  one light is drawn for every two, then four, then eight beside each other, that many times as bright, so the ball
  gives off as much light as all of them do. Whoever hangs well clear of it is always drawn on their own.
- When a picture takes too long, people further off get coarser first, and only then is it worked out in fewer pixels, never
  under about one to each of the page's (`lessOf` in `scene.ts`). How big a light is goes by the screen, whatever that is.
- *Where over the ground* somebody hangs isn't in the data, so that part is composed. People who are next
  to each other on the curve share a table, because the gap between them is a hundredth of a
  millimetre. Where the gap gets wider than 12 cm nobody shares anything any more, and that happens
  by itself, high up.
- The 240 tables nearest to the start are dealt by hand so that together they are spread up the
  curve the way the world is. Near you, everybody moves over until nobody sits in somebody else's lap.
- Over 25 metres there are few enough people to be a sky. Six in ten of them are on the side you end up
  facing, and every couple of metres somebody is close enough to the way up to be seen for who they are.
  Their heights are their incomes like everybody else's. Only the direction is picked.
- Whoever is over you keeps a smallest size and brightness however far up they are, some brighter than others.
- The planet is small enough that the far edge is 27 metres away at head height.
- Red is you: the lantern, your shoes, your light. Nobody else wears it or is lit by it.
- There are no stars in this sky. Every light is somebody.
- Who somebody is comes from where they live. `crowd.ts` gives each figure a country, at every height, and `origins.ts` says which
  families of looks that country has and what is ordinarily worn there; skin, hair and clothes follow from one of those. What
  somebody does and wears is drawn before anybody asks who they are, so it says nothing about what they make. The table is a
  rough one, eleven looks for everybody alive.
- The names are single people, and none of them is here. Each has a thing hanging where they would be, about as big as
  they are, with a light of its own and nobody near it: a projector, a football, a guitar, a box, a car. No maker's
  marks, and none of it is a comment on anybody. The last 10,000 people are one light each.
- Nobody has a real person's face, and no face was taken from a picture of anybody.
- Nobody hangs straight under your shoes. Whoever would have is at the same height, a little to the side.
- Touch somebody and they look at you and their light goes up. Alone they turn round, chair and all; at a table they look
  over their shoulder; asleep they sleep on.
- The moon is the right size and in the right place. It is lit from the side because that looks better.

## The way out

- `rush()` in `path.ts` is one curve through a few heights and a second to each. It starts from whatever height
  you leave from.
- The last figure stands for the last 10,000 people. From about a kilometre up it isn't drawn, and they are instead: 10,000
  lights, each as high as that person is on the curve (`incomeAt`). `tests/ride-rush.test.ts` counts them against `below()`.
  Five of those places belong to the names and three to people you go past, so each of those is a light, or themselves, and never both.
- They all hang straight out from the planet, so they get further apart with every metre, and that is all the thinning there is.
  Six in ten are over the side you go up from. Which side somebody is over isn't in the data, for them or for anybody.
- How big a light looks up there is made up, like a star's: a lamp forty kilometres off is nothing at all. So is how fast somebody goes
  by: at that second you really are as high as they are, but at 200 km a second nobody would see a guitar. For about a second it is slow
  enough to know what it is.
- The lights are drawn from where they were a 45th of a second ago to where they are, so that at that speed they are lines.
- The moon has its own size and its own height. How far off to the side it is, 2,600 km, is picked, so that you go round it and not into it.

## The snap

- `snap()` in `path.ts` holds everything still for `HOLD` seconds, the clock of the crowd too, and then goes from your guess to your own
  height in a third to half a second, gathering speed all the way and stopping dead. `here()` starts with the shake that gives you.
- `cold` in the director goes on in one frame and stays on until `begin()`. In the shaders it's `uCold`: the lamps are nearly out, there is one
  hard cold light from the side, the haze is dark, and `FINAL_F` takes the colour out of everything that isn't red.
- Nobody is within 1.2 m of your eyes, wherever they go. `seating.ts` moves whoever would be a little to the side. If a shot goes somewhere
  new, tell `eyes` in there about it. `tests/ride-room.test.ts` rides the whole way and measures to what people are made of, not to where they
  stand. `SAY=1` says who came nearest.
- `pull()` is a hand and `home()` is a rubber band: both go by powers, so a metre near the grass counts as much as a thousand kilometres later on.
- Round one's fall back in, the person who lifts their light to you and your own hand (`hand.ts`, `HELLO`, `uAnswer`) aren't used any more, and nothing
  for them is downloaded. The code is still there.

## When something gets in the way

- The browser can take the GPU back whenever it likes: a phone that wants its memory, a laptop that slept. Then `scene.ts`
  waits for it, sends everything over again a little at a time, and the evening goes on from the second where it stopped.
  `onLost` tells the page. `still()` rejects meanwhile.
- A tab that was away for a second or for an hour comes back to the same moment. A slow picture is another matter: the evening
  keeps its own time through up to a fifth of a second, so it takes as long on a slow phone as on a fast one.
- A phone turned round in the middle of a move eases into the other framing instead of jumping to it.
- After `close()` the canvas is used up. `openRide` on it again says so.

`tests/ride-life.test.ts` goes through all of that without a GPU, with incomes from five cents to five million dollars a day.

## Whoever is a little way off

Looking down past your shoes there are ten thousand people between ten and sixty pixels tall. As bodies there is room for
fifty triangles each, and fifty triangles are a torn bit of paper. So from about sixty pixels down they are pictures of
themselves.

- **Taking them.** Once the evening has begun, `Pictures.take` goes round each of the 48 kinds of evening in the crowd and takes
  it from 38 sides, more of them from above, because that is where you look from. Four a frame, on the visitor's own GPU, so
  nothing more is downloaded and nothing waits: until all of them are there everybody has a body, like before. It takes
  about nine seconds. With six a frame, now and then one was late.
- **What is in one.** Not colours. Each pixel is 32 bits: how much of it is somebody, what of them it is (skin, top, hair, a lamp),
  how much sky and how much of their own lamp get there, how deep it is, and which way it faces. So one picture does for
  everybody who spends the evening that way, in their own clothes, and `body.ts`'s own light falls on it, word for word: the text is
  cut out of `BODY_F`, and it says so if that has changed too much to find.
- **Looking at one.** For every pixel the shader looks up how deep the nearest side is there, moves along the line you look
  along by that much, and looks again, three times. That is what turns somebody as you go past instead of flipping them.
  If the line went through air on the way and never came to rest, there is nobody there: without that rule people
  have a second head beside the first. Following the line step by step until it met something was no better to look
  at, and cost as much as all the rest.
- **From one side to the next.** Somebody on the way is drawn twice, one picture coming in over another that is all there. It was one
  picture before, with every pixel picking a side for itself, and that looked like sand.
- **Only whole quarters.** A pixel is four small ones, so how much of somebody is in it is rounded to a quarter, for pictures and
  for bodies on their way out. Asked for anything in between, a GPU makes a chequerboard of it.
- **Whoever is nearest is painted first,** so that the ones behind them cost nothing. That is also why they are as deep as a
  sheet of paper and don't write a depth of their own: a shader that does has to be run for everybody, hidden or not.
- **Wheels.** They are thinner than a pixel of a picture, so somebody in a wheelchair keeps their body until they are much smaller
  than everybody else. At fifty pixels it is one of the coarser bodies, too: the finer ones have wheels as thin as they really
  are, and that small those are a row of dots. Close to, it is the finest there is, like anybody's.
- **Keep that shader short.** On a Mac, a browser gives every pixel room for the longest thing a shader could do, even if it stops on
  the first line. With the bodies' own `weave` in it, all of this took five times as long in Chrome and nothing of the
  kind in `native.ts`. So pictures have a small weave of their own, called once. A list of uniforms in there is as bad, because
  every pixel gets a copy of it, so the sides and the dyes come out of a table. Time it in a browser, not only in `native.ts`.
- **Changing over.** A body only starts to go when the picture behind it is all there, and a picture when the dot behind it is.
  Everybody does it at a size of their own, so it never goes through the crowd like a line. The first time, they go over from
  the far end up, about as many a frame, for most of a second. Whoever is touched has a body wherever they are, because a
  picture can't turn its head.
- **Room.** 30 MB, on a phone and on a laptop, and never more than 32: if the people grow, `plan` makes all of them a little
  smaller until they fit. On a GPU that can't have a sheet that size as well.
- When a picture takes too long, `lessOf` asks for less detail. Then a few more of the biggest ones are pictures, and whoever is
  between that and about 120 pixels tall gets coarser. From there up nobody does (`CLOSE` in `near.ts`), however slow it goes: there are
  thirty of them at most, and one of them may be sitting beside you.
- When the GPU is taken away they are gone too, and are taken again after everything else is back.

`tests/ride-pictures.test.ts` holds all of that, and what six views cost on three screens.

## How the people are made

`bake/` makes them, once, on a computer with time for it, and the page only ever gets the four small files.

- The bodies come from MakeHuman's base mesh and its sliders for age, build and where somebody's family is from. The
  mesh and the sliders are CC0; `bake/LICENCES.md` has where each file is from. `bun fetch.ts` gets them. Nothing else is
  borrowed: no scans, no photographs, no textures.
- `pose.ts` puts a body in its posture and its hands on whatever they are holding. `dress.ts` cuts the clothes to the body
  and `cloth.ts` lets them fall on it for a few seconds. `head.ts`, `hair.ts` and `things.ts` are the rest.
- `cast.ts` is who there is: one entry each, with a body, a pose, what they wear, what they have with them and where their
  light is. Children are dressed like children, plainly and all of them. `alone.ts` is the five things over the names.
- `person.ts` then throws away whatever can't be seen, thins the rest to eight sizes (from about 5,000 triangles to 28) and
  works out once how much sky and how much of their own lamp reaches each corner. The face is drawn by `body.ts`, a few lines on a
  smooth head, so that nobody is anybody.
- `me.ts` and `sculpt.ts` are your own legs and your hand, out of soft shapes: canvas shoes, a bit of sock, jeans with the bottoms
  turned up. They hang from the knee, so the feet can swing.

      cd bake && bun install && bun fetch.ts
      bun bake.ts              # whoever changed, then all the files. under a minute when little did, ten for everybody
      bun look.ts out.png tea,father head=1    # a contact sheet, without a browser

Dressed and lit people are kept in `~/.cache/people-real`, so only what changed is made again. It can be thrown away.

`bun native.ts out/ 1280x800 daily=19.6 2.6 24` draws the same shaders through the Mac's OpenGL, for stills and
timings (`bench=30`) on a day when no browser can be had. `19.6:here1` is $19.6 a day, a second after the snap; also `guess`, `snap0.9`,
`other`, `rest`, `51km`, `ball`, `rush4.2`, `top3`, `last` and `name3`, `touch=10` for somebody ten metres off, and several sizes at once as
`1280x800,390x844`.
