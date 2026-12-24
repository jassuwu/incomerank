# the ride

what a stranger should understand in ten seconds: **everyone alive is in here, each as many metres up as the
dollars they make in a day, and i just went up past nearly all of them.**

## the world

it's evening everywhere at once. you type a number, the sun goes down behind the page, and you're standing in grass
with everybody. they hang in the air at the height of what they make, and each of them has a light.

- **a dollar a day is a metre.** no log axis, no trick. half of the world is within four metres of the grass.
- **one figure is 10,000 people**, so all 814,181 of them are there. nobody is sampled out. far away a figure is only
  its light, and it's the same light they were holding up close.
- **there are no stars in this sky.** every light is somebody.
- **everybody is from somewhere.** who is at each height comes out of the surveys, country by country, and what they
  look like and wear follows where they live.

## the shot

1. **the page.** paper, a number, a country. the ride loads while you type.
2. **dusk.** the paper turns into the sky, the lights come on. "8.1 billion people."
3. **the guess.** you hang from a red lantern and go up and down with it as you drag.
4. **the snap.** you say that's my guess, and for three quarters of a second nothing moves and nothing sounds. then every
   lamp is out in one frame, the light is cold, and you're pulled off your guess to where you really are. one number:
   how many people make less than you, or more, whichever is more of them. it never gets warm again after that.
5. **the other number**, and then your rank, and a line at the side with three people on it: the poorest, you, the richest.
6. **your hands.** drag up and you pull yourself up; the crowd, the line and the count under you go with it, at true
   scale. let go and it takes you back to your own height, like a rubber band.
7. **up top.** or press the button and it goes all the way by itself: past the last 10,000, where one light is one person,
   past a few names, past the moon, to the last one. under it there is one light, and that is everybody.
8. **the paper** comes up over it with the numbers, the card and the method. it's one button away the whole time.

## rules

- **dream logic in how it looks, never in the numbers.** heights come from `src/lib/crowd.ts` and nothing moves them.
  only where somebody is over the ground is ours to pick.
- **the line at the side is to scale.** a pixel is the same number of metres all the way up it. the richest is off the end
  of it, over a gap, until you've gone far enough to fit them on, and by then you and the poorest are one dot.
- **say the number and what it counts, and stop.** the page doesn't greet anybody, joke or comfort.
- **dignity.** you're one of them. nobody is a prop, nobody is sad scenery, poor isn't one country and rich isn't another.
  what somebody is doing has nothing to do with what they make. no real faces, the famous included.
- **what you typed stays here.** it isn't in the link, on the card, or written on the picture. your height on the line is
  worked out from the rank on the screen, so a recording says nothing the rank doesn't.
- **red is you.** the lantern, your shoes, your dot on the line. nobody else gets that red.
- a phone is as good as a laptop. less motion gets stills, with the same words. no webgl gets pictures.
- there's always a way out: the paper's edge is at the bottom of the screen the whole time.

the first round had a longer ride with a fall back in, a hello and a morning. it's at the tag `round-one`, and why it
changed is in [`round-two.md`](./round-two.md).

## how it fits together

- `src/ride/` is the scene. it knows no words and touches no page. `src/ride/index.ts` is the only file to import.
- `src/lib/evening.ts` is what it sounds like. all code, no recordings.
- `src/scripts/` is the page: the form, the words, the buttons, the card.

the types are in `src/ride/scene.ts` (`Ride`, `Now`, `Moment`, `Phase`), each with a line on what it means.

`daily` everywhere is US dollars a day, and so also metres.

what the types don't say:

- `letGo()` starts the snap: `letGo`, then `cold` 0.75 seconds later in the same frame as the lamps go out, then `arrive`
  0.3 to 0.52 seconds after that. nobody can skip it.
- in `here`, `other` comes 4.2 seconds after `arrive` and `rest` 8.4 seconds after. `skip()` goes to the next of them.
- `pull()` can be called on every pointer move. it's the phase `visit`, and near somebody with a name it's them you
  come to. `home()` is the rubber band. neither does anything before `here`.
- `keepGoing()` works from `here` and from a visit. nothing on the way stops, except in `calm`, where it's eight stills that
  wait to be asked: the ball, the last 10,000, the four names, the moon and the car. `ball` stays for three seconds.
- a `name` fires when you are level with them. `at.by` has them from about nine tenths of a second before to a tenth of a
  second after, and never more than two at a time. the car has no `name` of its own: `now.stop` is it from `top` on.
- `begin()` works again and again without loading anything twice: that's "try another", and it's warm again.
- a moment carries the height it happened at: the guess for `letGo`, yours for the ones after it, the stop's own for `last`,
  `name`, `moon` and `top`.
