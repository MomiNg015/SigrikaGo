// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOME_ONBOARDING_STEPS } from "./homeOnboardingScript.js";
import HomeOnboarding, { revealGuideTarget } from "./HomeOnboarding.jsx";

// Paint fidelity is covered in the real browser. Keep jsdom focused on behavior.
vi.mock("./HomeGuideHighlight.jsx", () => ({ default: () => <div inert aria-hidden="true"><button type="button">paint-only copy</button></div> }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 30, top: 50, right: 180, bottom: 150, width: 150, height: 100 });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const character = { portrait: "/portrait.webp", palette: "#ff9b4d" };

it("shows each instruction with its actionable target immediately, without an empty repeat step", () => {
  const pairs = [
    ["handbook-intro", "sigrika-card", "skill"],
    ["match-intro", "spark-category", "regular"],
    ["team-intro", "team-characters", "team-rounds"]
  ];
  const targets = [...new Set(HOME_ONBOARDING_STEPS.map(step => step.target).filter(Boolean))];
  const surfaces = [...new Set(HOME_ONBOARDING_STEPS.map(step => step.surface).filter(Boolean))];
  const open = vi.fn();
  const { container } = render(<>
    {targets.map(target => <button key={target} data-home-guide={target} aria-label={target} onClick={() => open(target)}>{target}</button>)}
    {surfaces.map(surface => <section key={surface} className={surface.slice(1)}>
      {surface === ".resume-modal" && <div className="profile-tablet-interface" />}
    </section>)}
    <HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()} />
  </>);
  expect(HOME_ONBOARDING_STEPS.filter(step => !step.choice).every(step => Boolean(step.text))).toBe(true);
  for (const step of HOME_ONBOARDING_STEPS) {
    if (step.choice) break;
    const pair = pairs.find(([id]) => id === step.id);
    if (pair) {
      expect(container.querySelector(".home-guide-panel p").textContent).toBe(step.text);
      expect(screen.getByRole("button", { name: `点击${pair[1]}继续引导` })).toBeTruthy();
      open.mockClear();
    }
    fireEvent.click(container.querySelector(step.action ? ".home-guide-target" : ".home-guide-advance-plane"));
    if (pair) {
      expect(open).toHaveBeenCalledExactlyOnceWith(pair[1]);
      expect(container.querySelector(".home-onboarding").dataset.step).toBe(pair[2]);
      expect(container.querySelector(".home-guide-panel p").textContent).not.toBe(step.text);
    }
  }
});

describe("home guide interaction boundary", () => {
  it("keeps a fixed avatar outside the measured scroll panel at the same top position", () => {
    const { container } = render(<HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()} />);
    const panel = container.querySelector(".home-guide-panel");
    const artwork = container.querySelector(".home-guide-portrait-layer");
    expect(artwork.parentElement).toBe(panel.parentElement);
    expect(artwork.style.top).toBe(panel.style.top);
    expect(artwork.style.left).toBe(panel.style.left);
    expect(artwork.style.width).toBe(panel.style.width);
    expect(artwork.style.getPropertyValue("--npc-dialogue-height")).toBe("");
    expect(panel.querySelector("img")).toBeNull();
    expect(panel.querySelector(".tutorial-npc-portrait-slot")).not.toBeNull();
    expect(artwork.querySelector("img").src).toContain("sigrika/smile-avatar.webp");
    expect(artwork.querySelector(".tutorial-npc-portrait-slot").style.getPropertyValue("--tutorial-npc-color")).toBe(character.palette);
    expect(panel.querySelector(".tutorial-battle-dialogue").style.getPropertyValue("--tutorial-npc-color")).toBe(character.palette);
    expect(panel.style.top).toBe("66px");
    fireEvent.error(artwork.querySelector("img"));
    expect(artwork.querySelector("img").getAttribute("src")).toBe("/portrait.webp");
    expect(artwork.querySelector(".standard-npc-slot")).toBeNull();
    expect(panel.querySelector(".standard-npc-slot")).not.toBeNull();
  });
  it("blocks unrelated and direct underlying actions, only activating the instructed target once", () => {
    const open = vi.fn();
    const purchase = vi.fn();
    const finish = vi.fn();
    const { container } = render(<>
      <button data-home-guide="handbook" onClick={open}>真实手册</button>
      <button onClick={purchase}>购买</button>
      <HomeOnboarding character={character} overlaySetters={{}} onFinish={finish} />
    </>);
    fireEvent.click(screen.getByText("购买"));
    expect(purchase).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector(".home-guide-advance-plane"));
    fireEvent.click(container.querySelector(".home-guide-advance-plane"));
    expect(container.querySelector(".home-guide-target")).not.toBeNull();
    fireEvent.click(screen.getByText("真实手册"));
    expect(open).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(finish).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector(".home-guide-target"));
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "跳过引导" }));
    expect(finish).toHaveBeenCalledWith("skipped");
  });

  it("clicking dialogue first reveals the current line, then advances", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { container } = render(<HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()} />);
    const dialogue = container.querySelector(".tutorial-battle-dialogue");
    fireEvent.click(dialogue);
    expect(container.querySelector("p").textContent).toBe("对了，之前光聊围棋了，还没向你介绍我们围棋部呢。");
    expect(screen.queryByRole("button", { name: "点击任意位置继续" })).toBeNull();
    fireEvent.click(dialogue);
    const guide = screen.getByRole("dialog", { name: "主界面引导" });
    expect(guide.dataset.step).toBe("handbook");
    expect(guide.dataset.placementReady).toBe("false");
    expect(screen.queryByRole("status")).toBeNull();
    // Missing target never advances or consumes the tour, but skip is always available.
    fireEvent.click(container.querySelector(".home-guide-advance-plane"));
    expect(guide.dataset.step).toBe("handbook");
    expect(screen.getByRole("button", { name: "跳过引导" }).disabled).toBe(false);
  });
});

it("centers the reply without the NPC dialogue and keeps only an icon skip control", () => {
  const { container } = render(<>
    <button data-home-guide="handbook">handbook</button><button data-home-guide="sigrika-card">sigrika</button>
    {["match", "practice", "resume", "spark-category", "regular-card", "team-card", "team-characters"].map(target => <button key={target} data-home-guide={target}>{target}</button>)}
    <div className="house-modal character-details-modal match-mode-modal resume-modal team-lineup-picker" />
    <HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()} />
  </>);
  expect(container.querySelector(".home-guide-panel").style.top).toBe("66px");
  const skip = screen.getByRole("button", { name: "跳过引导" });
  expect(skip.textContent).toBe("");
  expect(skip.querySelector("svg")).not.toBeNull();
  for (const step of HOME_ONBOARDING_STEPS) {
    if (step.choice) break;
    if (step.id === "practice") expect(container.querySelector(".home-guide-panel").style.top).toBe("171px");
    fireEvent.click(container.querySelector(step.action ? ".home-guide-target" : ".home-guide-advance-plane"));
  }
  expect(container.querySelector(".tutorial-battle-dialogue")).toBeNull();
  expect(container.querySelector(".home-guide-choice-panel button").textContent).toContain("其它部员呢");
  fireEvent.click(container.querySelector(".home-guide-choice"));
  expect(container.querySelector(".tutorial-battle-dialogue")).not.toBeNull();
});

it("retains the spotlight across dialogue on the same target and replaces it only when focus changes", () => {
  const targets = [...new Set(HOME_ONBOARDING_STEPS.map(step => step.target).filter(Boolean))];
  const surfaces = [...new Set(HOME_ONBOARDING_STEPS.map(step => step.surface).filter(Boolean))];
  const openTeam = vi.fn();
  const finish = vi.fn();
  const { container } = render(<>
    {targets.map(target => <div key={target} data-home-guide={target}><button onClick={target === "team-characters" ? openTeam : undefined}>{target}</button></div>)}
    {surfaces.map(surface => <section key={surface} className={surface.slice(1)}>
      {surface === ".resume-modal" && <div className="profile-tablet-interface" />}
    </section>)}
    <HomeOnboarding character={character} overlaySetters={{}} onFinish={finish} />
  </>);
  let previousSelector;
  let previousSpotlight;
  for (const step of HOME_ONBOARDING_STEPS) {
    expect(container.querySelector(".home-onboarding").dataset.step).toBe(step.id);
    const selector = step.target || step.surface;
    const spotlight = container.querySelector(".home-guide-spotlight");
    if (selector) {
      expect(spotlight).not.toBeNull();
      if (selector === previousSelector) expect(spotlight).toBe(previousSpotlight);
      else expect(spotlight).not.toBe(previousSpotlight);
    } else expect(spotlight).toBeNull();
    previousSelector = selector;
    previousSpotlight = spotlight;
    fireEvent.click(container.querySelector(step.choice ? ".home-guide-choice" : step.action ? ".home-guide-target" : ".home-guide-advance-plane"));
  }
  expect(openTeam).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith("completed");
});

it("does not scroll visible targets and only reveals clipped targets with nearest alignment", () => {
  const target = document.createElement("button");
  target.scrollIntoView = vi.fn();
  revealGuideTarget(target);
  expect(target.scrollIntoView).not.toHaveBeenCalled();
  target.getBoundingClientRect = () => ({ top: -80, bottom: -30, left: 30, right: 80 });
  revealGuideTarget(target);
  expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest", behavior: "instant" });
});

it("blocks wheel and touch scrolling on the guide plane", () => {
  const { container } = render(<HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()} />);
  const plane = container.querySelector(".home-guide-advance-plane");
  expect(fireEvent.wheel(plane, { deltaY: 300 })).toBe(false);
  expect(fireEvent.touchMove(plane)).toBe(false);
});

it("keeps the current NPC and avatar hidden until a delayed target is positioned", () => {
  const frames = new Map();
  let sequence = 0;
  vi.stubGlobal("requestAnimationFrame", callback => { frames.set(++sequence, callback); return sequence; });
  vi.stubGlobal("cancelAnimationFrame", id => frames.delete(id));
  const { container } = render(<HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()}/>);
  fireEvent.click(container.querySelector('.home-guide-advance-plane'));
  expect(container.querySelector('.home-onboarding').dataset.step).toBe('handbook');
  expect(container.querySelector('.home-guide-panel').style.visibility).toBe('hidden');
  expect(container.querySelector('.home-guide-portrait-layer').style.visibility).toBe('hidden');
  const target = document.createElement('button');
  target.dataset.homeGuide = 'handbook';
  target.getBoundingClientRect = () => ({ left: 50, top: 480, right: 200, bottom: 580, width: 150, height: 100 });
  document.body.append(target);
  act(() => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback()); });
  const panel = container.querySelector('.home-guide-panel');
  const avatar = container.querySelector('.home-guide-portrait-layer');
  expect(panel.style.visibility).toBe('visible');
  expect(panel.style.top).toBe('601px');
  expect(avatar.style.top).toBe(panel.style.top);
  expect(avatar.style.visibility).toBe('visible');
  target.remove();
});

it("does not carry a fully revealed previous line into a new step", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const { container } = render(<HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()}/>);
  fireEvent.click(container.querySelector('.tutorial-battle-dialogue'));
  expect(container.querySelector('.home-guide-panel p').textContent).toBe(HOME_ONBOARDING_STEPS[0].text);
  fireEvent.click(container.querySelector('.tutorial-battle-dialogue'));
  expect(container.querySelector('.home-guide-panel p').textContent).not.toBe(HOME_ONBOARDING_STEPS[1].text);
});

it("keeps inert paint-copy buttons out of the guide keyboard cycle", () => {
  const { container } = render(<><button data-home-guide="handbook">handbook</button><HomeOnboarding character={character} overlaySetters={{}} onFinish={vi.fn()}/></>);
  fireEvent.click(container.querySelector('.home-guide-advance-plane'));
  const guide = container.querySelector('.home-onboarding');
  guide.focus();
  fireEvent.keyDown(guide, { key: 'Tab' });
  expect(document.activeElement).toBe(container.querySelector('.home-guide-target'));
  fireEvent.keyDown(document.activeElement, { key: 'Tab' });
  expect(document.activeElement).toBe(container.querySelector('.home-guide-skip'));
  fireEvent.keyDown(document.activeElement, { key: 'Tab' });
  expect(document.activeElement).toBe(container.querySelector('.home-guide-target'));
});
