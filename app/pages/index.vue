<template>
    <div
        ref="scroller"
        tabindex="-1"
        class="font-brand h-dvh overflow-y-auto outline-none"
    >
        <a
            href="#content"
            class="sr-only rounded-md bg-default px-3 py-2 text-sm font-medium text-highlighted outline-primary focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:px-3 focus:py-2 focus:outline-2"
        >
            Skip to content
        </a>

        <header class="border-b border-default">
            <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
                <BrandLink />

                <nav aria-label="Main" class="flex items-center gap-2">
                    <UButton
                        :to="repositoryUrl"
                        icon="i-lucide-github"
                        color="neutral"
                        variant="ghost"
                        aria-label="GitHub"
                    >
                        <span class="hidden sm:inline">GitHub</span>
                    </UButton>

                    <UButton
                        :to="appLink.to"
                        :label="appLink.label"
                        color="neutral"
                        variant="outline"
                    />
                </nav>
            </div>
        </header>

        <main id="content" tabindex="-1" class="outline-none">
            <div class="mx-auto max-w-6xl px-4 pt-14 pb-10 sm:px-6 lg:pt-20">
                <div class="grid gap-x-12 gap-y-6 lg:grid-cols-[7fr_5fr] lg:items-end">
                    <h1 class="max-w-xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance text-highlighted sm:text-6xl">
                        Know when your API goes down
                    </h1>

                    <div class="max-w-xl">
                        <p class="text-pretty text-toned">
                            {{ description }}
                        </p>

                        <div class="mt-6 flex flex-wrap gap-3">
                            <UButton
                                :to="appLink.to"
                                :label="appLink.label"
                                size="lg"
                                class="bg-red-600 hover:bg-red-700 active:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700 font-semibold text-white outline-primary outline-offset-2 focus-visible:outline-2"
                            />

                            <UButton
                                :to="repositoryUrl"
                                label="View on GitHub"
                                color="neutral"
                                variant="outline"
                                size="lg"
                            />
                        </div>
                    </div>
                </div>

                <SampleMonitorList class="mt-14 lg:mt-20" />
            </div>

            <section id="checks" aria-labelledby="checks-heading" class="border-t border-default">
                <div :class="sectionClass">
                    <h2 id="checks-heading" :class="headingClass">
                        Checks
                    </h2>

                    <dl class="divide-y divide-default">
                        <div v-for="row in checkRows" :key="row.label" :class="rowClass">
                            <dt class="text-muted">
                                {{ row.label }}
                            </dt>

                            <dd class="text-highlighted">
                                {{ row.value }}
                            </dd>
                        </div>
                    </dl>
                </div>
            </section>

            <section id="alerts" aria-labelledby="alerts-heading" class="border-t border-default">
                <div :class="sectionClass">
                    <h2 id="alerts-heading" :class="headingClass">
                        Alerts
                    </h2>

                    <div>
                        <p class="text-highlighted">
                            Sent when an endpoint goes offline, recovers or answers slowly.
                        </p>

                        <p id="sample-alerts-label" class="mt-8 text-sm text-muted">
                            Sample data
                        </p>

                        <div
                            role="group"
                            aria-labelledby="sample-alerts-label"
                            class="mt-3 mb-8 grid gap-8 border-t border-default pt-6 md:grid-cols-2"
                        >
                            <SampleAlert :alert="sampleAlerts.offline" />

                            <SampleAlert
                                :alert="sampleAlerts.recovered"
                                class="border-t border-default pt-8 md:border-t-0 md:border-l md:pt-0 md:pl-8"
                            />
                        </div>

                        <p class="text-muted">
                            Discord and Slack get a formatted message. Any other HTTPS address gets JSON.
                        </p>
                    </div>
                </div>
            </section>

            <section id="history" aria-labelledby="history-heading" class="border-t border-default">
                <div :class="sectionClass">
                    <h2 id="history-heading" :class="headingClass">
                        History
                    </h2>

                    <dl class="divide-y divide-default">
                        <div v-for="row in historyRows" :key="row.label" :class="rowClass">
                            <dt class="text-muted">
                                {{ row.label }}
                            </dt>

                            <dd class="text-highlighted">
                                {{ row.value }}
                            </dd>
                        </div>
                    </dl>
                </div>
            </section>

            <section id="self-host" aria-labelledby="self-host-heading" class="border-t border-default">
                <div :class="sectionClass">
                    <h2 id="self-host-heading" :class="headingClass">
                        Run it yourself
                    </h2>

                    <div class="min-w-0">
                        <p class="text-highlighted">
                            MIT licensed. You need Node.js, pnpm, PostgreSQL and Redis.
                        </p>

                        <pre
                            tabindex="0"
                            role="region"
                            aria-label="Setup commands"
                            class="my-6 overflow-x-auto rounded-md bg-elevated p-4 text-sm leading-6 text-highlighted outline-primary focus-visible:outline-2"
                        ><code>{{ setupCommands }}</code></pre>

                        <a :href="`${repositoryUrl}#getting-started`" :class="linkClass">
                            Read the setup guide
                        </a>
                    </div>
                </div>
            </section>
        </main>

        <footer class="border-t border-default">
            <nav aria-label="Footer" class="mx-auto flex max-w-6xl gap-6 px-4 py-8 text-sm sm:px-6">
                <a :href="repositoryUrl" :class="linkClass">
                    GitHub
                </a>

                <a :href="`${repositoryUrl}/blob/main/LICENSE`" :class="linkClass">
                    MIT License
                </a>
            </nav>
        </footer>
    </div>
</template>

<script setup lang="ts">
import { retentionDays } from '#shared/utils/settings'

definePageMeta({
    layout: false
})

const title = 'VaxenPing - Know when your API goes down'
const description = 'VaxenPing checks your HTTP endpoints on a schedule, records the status and response time of every check, and posts to Discord, Slack or your own webhook when something breaks.'
const repositoryUrl = 'https://github.com/vaxendev/vaxen-ping'

useHead({ titleTemplate: null })

useSeoMeta({
    title,
    ogTitle: title,
    description,
    ogDescription: description,
    ogType: 'website'
})

const { initialized, isAuthenticated, fetchSession } = useAuth()

await callOnce('landing-session', async () => {
    if (!initialized.value) {
        await fetchSession().catch(() => {})
    }
}, { mode: 'navigation' })

const appLink = computed(() => isAuthenticated.value
    ? { to: '/dashboard', label: 'Dashboard' }
    : { to: '/login', label: 'Log in' }
)

const formatChoices = (choices: string[]) =>
    `${choices.slice(0, -1).join(', ')} or ${choices.at(-1)}`

const checkRows = [
    { label: 'Interval', value: `Every ${formatChoices(intervalOptions.map(({ label }) => label))}` },
    { label: 'Method', value: 'GET or HEAD' },
    { label: 'Timeout', value: formatChoices(timeoutOptions.map(({ label }) => label)) },
    { label: 'Expected status', value: '2xx or 3xx, 2xx only, or a specific code such as 401' }
]

const historyRows = [
    { label: 'Response times', value: 'Last hour, 6 hours, 24 hours or 7 days' },
    { label: 'Uptime', value: '24 hours, 7 days or 30 days' },
    { label: 'Logs', value: `Kept for ${formatChoices(retentionDays.map(String))} days` },
    { label: 'Download', value: 'CSV export' }
]

const setupCommands = `git clone https://github.com/vaxendev/vaxen-ping.git
cd vaxen-ping
pnpm install
cp .env.example .env`

const sectionClass = 'mx-auto grid max-w-6xl gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_2fr] lg:py-20'
const headingClass = 'text-2xl font-semibold tracking-tight text-highlighted'
const rowClass = 'grid gap-x-6 gap-y-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[10rem_1fr]'
const linkClass = 'rounded-sm text-highlighted underline decoration-(--ui-border-accented) underline-offset-4 outline-offset-4 outline-primary hover:decoration-current focus-visible:outline-2'

const { hash } = useRoute()
const scroller = useTemplateRef('scroller')

onMounted(() => {
    if (hash && scroller.value?.scrollTop === 0) {
        document.getElementById(hash.slice(1))?.scrollIntoView()
    }

    if (document.activeElement === document.body) {
        scroller.value?.focus({ preventScroll: true })
    }
})
</script>
