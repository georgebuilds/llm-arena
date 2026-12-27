<script setup lang="ts">
import SampleExchange from "~/components/arena/SampleExchange.vue";

const title = "The late bus debate · LLM Arena scripted sample";
const description = "Read one scripted debate with its opening prompt, model roles and illustrative scorecard. No model or AI judge ran.";
const config = useRuntimeConfig();
const url = new URL(config.app.baseURL + "sample/", config.public.siteUrl).href;
useHead({
  title,
  link: [{ rel: "canonical", href: url }],
  meta: [
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ],
});
</script>

<template>
  <SampleExchange />
</template>
