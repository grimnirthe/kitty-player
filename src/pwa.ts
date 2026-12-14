import { registerSW } from 'virtual:pwa-register'

export function listenForAppUpdate(notify: (apply: () => void) => void): void {
  if (!import.meta.env.PROD || import.meta.env.VITE_KITTY_NATIVE === '1') return
  let apply = async (_reload?: boolean) => {}
  apply = registerSW({
    onNeedRefresh() {
      notify(() => {
        void apply(true)
      })
    },
  })
}
