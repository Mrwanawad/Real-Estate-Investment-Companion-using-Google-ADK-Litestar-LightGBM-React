"""Demo scene for docs/demo.gif, recorded on the live deployment.

Record:  python docs/demo/scene.py          (DEMO_URL points it at a local stack instead)
Compose: python ~/.claude/skills/demo-gif/scripts/compose.py docs/demo/build \\
         --out docs/demo.gif --width 920 --fps 13 --colors 128

The broker handoff is left out on purpose: it would create a lead in the production database.
"""

import asyncio
import os
import sys

sys.path.insert(0, os.path.expanduser("~/.claude/skills/demo-gif/scripts"))
from pathlib import Path

from director import Director, run

URL = os.environ.get("DEMO_URL", "https://reic-companion.mrwaanawad.workers.dev")
IDLE = "() => !document.querySelector('form.composer button.secondary').disabled"


async def turn_done(p):
    await asyncio.sleep(1.5)
    await p.wait_for_function(IDLE, timeout=200_000)


async def scene(d: Director):
    p = d.page
    await p.goto(URL, wait_until="domcontentloaded")
    chat = p.get_by_label("Ask about units, financing or returns")
    await chat.wait_for(timeout=60_000)
    await d.hold(2.0)
    d._log("nav", url=URL)

    await d.caption("Describe your goal", step=1)
    await d.type(chat, "I have 5M EGP and want to rent it out in New Cairo for 5 years", cps=22)
    await d.press("Enter")
    await d.fast(turn_done(p), label="Running the tools")

    await d.caption("Get matching units", step=2)
    await d.move(p.get_by_text("View listing").first)
    await d.hold(1.4)

    await d.caption("Compare cash, installments, mortgage", step=3)
    await d.focus(p.locator("table").first, zoom=1.3)
    await d.spotlight(p.locator("tr.highlight").first)
    await d.hold(1.8)
    await d.clear_spotlight()
    await d.unfocus()

    await d.caption("See the range of returns", step=4)
    await d.move(p.get_by_text("Median value at horizon"))
    await d.hold(2.0)

    await d.caption("Ask about policy, with sources", step=5)
    await d.type(chat, "What is the cancellation and refund policy?", cps=22)
    await d.press("Enter")
    await d.fast(turn_done(p), label="Searching documents")
    await d.move(p.get_by_text("Sources", exact=True).last)
    await d.hold(2.4)


run(
    scene,
    out=str(Path(__file__).with_name("build")),
    title="Real Estate Investment Companion",
    subtitle="From a budget and a goal to a decision, in English or Arabic",
    url_label="reic-companion.mrwaanawad.workers.dev",
    viewport=(1180, 760),
)
