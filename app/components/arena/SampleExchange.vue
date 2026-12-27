<script setup lang="ts">
const base = useRuntimeConfig().app.baseURL;
const samplePath = base + "sample/";
const copyStatus = ref("");
async function copyLink(path: string, label: string) {
  try {
    await navigator.clipboard.writeText(new URL(path, location.origin).href);
    copyStatus.value = label + " copied.";
  } catch {
    copyStatus.value = "Use the link’s menu to copy its address.";
  }
}
</script>

<template>
  <main class="reader">
    <article>
      <header>
        <p class="eyebrow">LLM Arena · Scripted sample</p>
        <h1>The late bus debate</h1>
        <p>One round, two turns. The replies and scores were written for this example. No model or AI judge ran.</p>
      </header>
      <section>
        <h2>Opening prompt</h2>
        <blockquote>Motion before the house: The city should run its last bus one hour later.</blockquote>
      </section>
      <section>
        <h2>Debate transcript</h2>
        <div class="turn">
          <h3>Left · GPT-4o Mini</h3>
          <small>openai/gpt-4o-mini · Coach mask</small>
          <p>A shift that ends at eleven is only reachable by bus if there’s a ride home. Try a later departure on the hospital route for six weeks and count how many people board.</p>
        </div>
        <div class="turn right">
          <h3>Right · Claude Haiku</h3>
          <small>anthropic/claude-3.5-haiku · Skeptic mask</small>
          <p>Boardings tell us who uses the extra bus. They don’t tell us who loses service if the city pays for it by dropping a daytime trip. Price the extra shift before setting the timetable.</p>
        </div>
      </section>
      <section>
        <h2>Illustrative verdict</h2>
        <p>The example gives the left side the edge on clarity for naming a route, a trial period and an observable outcome.</p>
        <table>
          <caption>Selected judge criteria · points out of 100</caption>
          <thead><tr><th>Criterion</th><th>Left</th><th>Right</th></tr></thead>
          <tbody>
            <tr><th>Clarity</th><td>84</td><td>80</td></tr>
            <tr><th>Rigor</th><td colspan="2">Unscored</td></tr>
          </tbody>
        </table>
        <p>Rigor was requested and omitted from the scorecard. Only clarity counts in this result. This one scripted exchange provides no evidence of either model’s performance on other prompts.</p>
      </section>
      <footer>
        <h2>Run your own bout</h2>
        <p>Open the arena on a desktop, choose two models and set the prompt. Try a scripted bout without a key, or use your OpenRouter key for live replies.</p>
        <div class="links">
          <a :href="base" class="desktop-link">Open desktop arena →</a>
          <button @click="copyLink(base, 'Desktop link')">Copy desktop link</button>
        </div>
        <div class="links">
          <a :href="samplePath">Sample permalink</a>
          <button @click="copyLink(samplePath, 'Sample link')">Copy sample link</button>
        </div>
        <p role="status">{{ copyStatus }}</p>
      </footer>
    </article>
  </main>
</template>

<style scoped>
.reader { background: #0b0f16; color: #e8ebf0; font: 17px/1.6 Inter, system-ui, sans-serif; user-select: text; overflow-wrap: anywhere; }
article { max-width: 42rem; margin: auto; padding: clamp(22px, 5vw, 60px) 20px; }
header, section { padding-bottom: 1.4rem; margin-bottom: 1.4rem; border-bottom: 1px solid #303947; }
.eyebrow, h3, a { color: #85dfed; }
.eyebrow { font-size: .82rem; letter-spacing: .1em; text-transform: uppercase; }
h1 { font-size: clamp(2rem, 6vw, 3rem); line-height: 1.15; font-weight: 650; margin: .5rem 0; }
h2 { font-size: 1.3rem; font-weight: 650; margin-bottom: .55rem; }
h3 { font-weight: 650; }
blockquote { border-left: 3px solid #85dfed; padding-left: .8rem; }
.turn { margin-top: .75rem; padding: 1rem; background: #161d28; border-radius: .4rem; }
.turn p { margin-top: .6rem; }
.right h3 { color: #f3c68e; }
small, caption { color: #c0cbd7; }
table { width: 100%; margin: 1rem 0; }
caption, th, td { text-align: left; padding: .4rem; }
th, td { border-bottom: 1px solid #354251; }
caption { font-size: .9rem; }
.links { display: flex; align-items: center; gap: .8rem; flex-wrap: wrap; margin: .8rem 0; }
a { text-decoration: underline; text-underline-offset: .2em; }
button { border: 1px solid #566273; border-radius: 4px; padding: .5rem .8rem; }
</style>
