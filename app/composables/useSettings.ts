export const useSettings = () => {
    const { user, redirectIfSignedOut } = useAuth()
    const toast = useToast()

    const { data: saved, status, error, refresh } = useFetch<Settings>('/api/settings', {
        key: computed(() => `settings:${user.value?.id ?? 'guest'}`),
        cache: 'no-store'
    })

    // Kept apart from the saved values, so that a refresh cannot overwrite them
    const edits = ref<Partial<Settings>>({})
    const saving = ref(false)
    const rejected = ref<{ field: keyof Settings, value: unknown, message: string }>()

    const savedSettings = computed<Settings>(() => ({ ...defaultSettings, ...saved.value }))
    const current = computed<Settings>(() => ({ ...savedSettings.value, ...edits.value }))

    const settingKeys = Object.keys(defaultSettings) as (keyof Settings)[]

    const setField = (key: keyof Settings, value: unknown) => {
        const { [key]: _, ...others } = edits.value

        edits.value = value === savedSettings.value[key] ? others : { ...others, [key]: value }
    }

    const form = reactive(Object.fromEntries(settingKeys.map(key => [key, computed({
        get: () => current.value[key],
        set: value => setField(key, value)
    })]))) as unknown as Settings

    const changes = computed(() => getChangedSettings(savedSettings.value, current.value))
    const isDirty = computed(() => Object.keys(changes.value).length > 0)

    const errors = computed<SettingsErrors>(() => {
        const found = getSettingsErrors(current.value)
        const problem = rejected.value

        if (problem && current.value[problem.field] === problem.value) {
            found[problem.field] ??= problem.message
        }

        return found
    })

    const isValid = computed(() => Object.keys(errors.value).length === 0)

    watch(error, error => error && redirectIfSignedOut(error))

    // The threshold is hidden while slow alerts are off, so its error could not be fixed
    watch(() => form.notifySlow, (notifySlow) => {
        if (!notifySlow && errors.value.slowThresholdMs) {
            form.slowThresholdMs = savedSettings.value.slowThresholdMs
        }
    })

    const save = async () => {
        if (saving.value || !saved.value || !isDirty.value || !isValid.value) return

        const submitted = edits.value

        saving.value = true

        try {
            saved.value = await $fetch<Settings>('/api/settings', {
                method: 'PATCH',
                body: changes.value
            })

            edits.value = Object.fromEntries(
                Object.entries(edits.value).filter(([key, value]) => value !== submitted[key as keyof Settings])
            )

            toast.add({
                title: 'Settings saved',
                color: 'success',
                icon: 'i-lucide-circle-check'
            })
        } catch (error) {
            if (await redirectIfSignedOut(error)) return

            const { message } = getRequestError(error)
            const field = (error as { data?: { data?: { field?: keyof Settings } } }).data?.data?.field

            if (field && field in defaultSettings) {
                rejected.value = {
                    field,
                    value: { ...savedSettings.value, ...submitted }[field],
                    message
                }

                return
            }

            toast.add({
                title: 'Could not save the settings',
                description: message,
                color: 'error',
                icon: 'i-lucide-circle-alert'
            })
        } finally {
            saving.value = false
        }
    }

    const resetDefaults = () => {
        Object.assign(form, defaultSettings)
    }

    return {
        form,
        saved,
        status,
        error,
        refresh,
        errors,
        isDirty,
        isValid,
        saving,
        save,
        resetDefaults
    }
}
