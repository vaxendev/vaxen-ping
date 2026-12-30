<template>
    <div class="flex w-full max-w-[900px] flex-col gap-6">
        <PasswordForm @changed="sessionList?.refresh()" />

        <SessionList ref="sessionList" />
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'auth'
})

const sessionList = useTemplateRef('sessionList')
</script>
