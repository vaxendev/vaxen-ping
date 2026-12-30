import type { MaybeRefOrGetter } from 'vue'

// For the default option of useFetch, which would otherwise empty the page after a failed poll
export const useKeptData = (key: MaybeRefOrGetter<string>) => {
    const { payload } = useNuxtApp()

    return () => payload.data[toValue(key)] as undefined
}
