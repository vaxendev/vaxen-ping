export default defineAppConfig({
    ui: {
        colors: {
            primary: 'red',
            neutral: 'zinc'
        },
        input: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-1!'
            }
        },
        select: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-1!'
            }
        },
        textarea: {
            slots: {
                base: 'focus-visible:outline-0! focus-visible:ring-1!'
            }
        }
    }
})