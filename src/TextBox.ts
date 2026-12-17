import { GenUtils } from "@ipota/functions"
import type { DigitalInput } from "@ipota/input"
import type { LessThan } from "@ipota/my-utils"

export interface TalkConfig {
    name?: string
    /** 1文字あたりの表示に要するフレーム数（既定値: 2。TextBoxのdefaultsで変えられる） */
    charInterval?: number
    canSkip?: boolean
}

/** flowの設定 */
export interface FlowConfig {
    name?: string
    /** 1文字あたりの表示に要するフレーム数（省くとTextBoxのdefaultsの値） */
    charInterval?: number
    /** 打ち終えてから次の台詞へ進むまでのフレーム数（既定値: 90） */
    hold?: number
}

/** sayで省いた項目に使う値。名前は会話ごとに違うので含めない */
export type TalkDefaults = Omit<TalkConfig, "name">

// --- 1. 返り値の型定義 (type プロパティによる XOR / 判別共用体) ---
export type AskSelectResult<Length extends number> = {
    type: "select"
    index: LessThan<Length>
}

export type AskCancelResult = {
    type: "cancel"
}

export type AskTimeoutResult = {
    type: "timeout"
}

// --- 2. オプションと型推論 ---
export interface AskOptions {
    /** 質問タイトル・メッセージ（例: "ほんとに？"） */
    title?: string
    /** キャンセル操作 (cancelキー) を許可するか */
    cancelable?: boolean
    /** タイムアウトまでのフレーム数 (未指定の場合は無制限) */
    timeoutFrame?: number
}

export type AskResult<Length extends number, O extends AskOptions> =
    | AskSelectResult<Length>
    | (O["cancelable"] extends true ? AskCancelResult : never)
    | (O["timeoutFrame"] extends number ? AskTimeoutResult : never)

// --- 3. TextBox クラス ---
export class TextBox {
    readonly box = document.createElement("div")
    private readonly name: HTMLElement
    private readonly text: HTMLElement
    private readonly option: HTMLElement
    private readonly timer: HTMLElement

    // say・ask・flowを始めるたびに増やす。後から始まったものに番を譲ったflowが箱に触らないようにする
    private turn = 0

    // boxをクリック/タップした瞬間を、「ok」が1回押されたのと同じ扱いにするためのフラグ
    private boxClickPending = false

    constructor(
        private readonly input: DigitalInput.Reader<"ok" | "cancel" | "up" | "down" | "right" | "left">,
        /** sayで省いた項目に使う値。あとから書き換えてもよい(文字送りの速さの設定など) */
        public defaults: TalkDefaults = {},
        /** trueの間は台詞を送り続ける(早送りのキーを押している間など)。canSkipがfalseの台詞も打ち終われば送る。選択肢では止まる */
        private readonly isFastForwarding: () => boolean = () => false,
    ) {
        this.box.innerHTML = `
            <div class="name"></div>
            <div class="text"></div>
            <div class="option"></div>
            <div class="timer-bar"><div class="timer-fill"></div></div>
        `
        this.name = this.box.querySelector(".name") as HTMLElement
        this.text = this.box.querySelector(".text") as HTMLElement
        this.option = this.box.querySelector(".option") as HTMLElement
        this.timer = this.box.querySelector(".timer-fill") as HTMLElement
        this.box.classList.add("hidden", "text-box")
        this.box.addEventListener("click", () => {
            this.boxClickPending = true
        })
    }

    // 「ok」が押されたか(boxのクリック待ちも1回分の押下として合成する)
    private isOkPushed(): boolean {
        if (this.input.isPushed("ok")) return true

        if (this.boxClickPending) {
            this.boxClickPending = false
            return true
        }

        return false
    }

    dispose() {
        this.box.remove()
    }

    // テキスト表示中かどうか(自爆操作の抑制などに使う)
    get isShowing(): boolean {
        return !this.box.classList.contains("hidden")
    }

    hide() {
        this.box.classList.add("hidden")
    }

    *say(texts: readonly string[], config: TalkConfig = {}) {
        this.turn++
        this.reset()
        this.show()

        for (const text of texts) {
            yield* this.saySingle(text, {
                name: config.name,
                charInterval: config.charInterval ?? this.defaults.charInterval,
                canSkip: config.canSkip ?? this.defaults.canSkip,
            })
            yield
        }

        this.box.classList.add("hidden")
        yield
    }

    /**
     * 選択肢を表示して入力を待つ
     */
    *ask<Length extends number, O extends AskOptions = AskOptions>(
        options: readonly string[] & { length: Length },
        { cancelable = false, title, timeoutFrame }: O = {} as O,
    ): Generator<void, AskResult<Length, O>, void> {
        this.turn++
        this.reset()
        this.show()

        // タイトルが指定されていればテキスト領域にセット
        if (title) {
            this.text.innerHTML = title
        }

        this.option.innerHTML = options.map((opt) => `<span>${opt}</span>`).join("")

        // 1. 競争させるジェネレータのオブジェクトを作成
        const tasks = {
            selection: this.waitSelection(options),
            cancel: cancelable ? this.waitCancel() : this.never(),
            timeout: timeoutFrame ? this.waitTimer(timeoutFrame) : this.never(),
        }

        // 2. GenUtils.race で最初に完了した方の結果を取得
        const result = yield* GenUtils.race(tasks)

        this.box.classList.add("hidden")

        if (result.key === "selection") {
            return result.value as AskResult<Length, O>
        } else if (result.key === "cancel") {
            return { type: "cancel" } as AskResult<Length, O>
        } else if (result.key === "timeout") {
            return { type: "timeout" } as AskResult<Length, O>
        }

        throw new Error()
    }

    /**
     * ボタンで送れない台詞を流す。textsを一つずつ打ち出しそれぞれholdフレーム置いて次へ進み最後に箱を閉じる。
     * 入力を待たないので歩かせるなどほかの処理と並べて回す。途中でsayかaskを始めるとそちらに箱を譲って黙って終わる。
     * 流している間の箱には text-box--flowing がつく
     */
    *flow(texts: readonly string[], { name = "", charInterval, hold = 90 }: FlowConfig = {}) {
        const turn = ++this.turn
        const alive = () => turn === this.turn

        this.reset()
        this.show()
        this.box.classList.add("text-box--flowing")
        this.name.innerHTML = name
        this.name.classList.toggle("hidden", name === "")

        for (const text of texts) {
            this.box.classList.add("text-box--typing")
            yield* this.typeText(text, charInterval ?? this.defaults.charInterval ?? 2, false, alive)
            this.box.classList.remove("text-box--typing")
            for (let f = 0; f < hold && alive(); f++) yield
            if (!alive()) return
        }

        this.box.classList.remove("text-box--flowing")
        this.box.classList.add("hidden")
    }

    private *never(): Generator<void, never, void> {
        while (true) yield
    }

    /**
     * ユーザーのキー選択入力を待つジェネレータ
     */
    private *waitSelection<Length extends number>(
        options: readonly string[] & { length: Length },
    ): Generator<void, AskSelectResult<Length>, void> {
        let index = 0
        this.selectOption(index)

        yield

        while (true) {
            if (this.isOkPushed()) {
                // this.playSe()
                return { type: "select", index: index as LessThan<Length> }
            }

            if (this.input.isPushed("right")) {
                // this.playSe()
                index = (index + 1) % options.length
                this.selectOption(index)
            } else if (this.input.isPushed("left")) {
                // this.playSe()
                index = (index + options.length - 1) % options.length
                this.selectOption(index)
            }

            yield
        }
    }

    private *waitCancel(): Generator<void, AskCancelResult, void> {
        while (!this.input.isPushed("cancel")) yield
        yield
        return { type: "cancel" }
    }

    /**
     * タイムアウトゲージを描画しながら時間をカウントするジェネレータ
     */
    private *waitTimer(frames: number): Generator<void, AskTimeoutResult, void> {
        const timerBar = this.box.querySelector(".timer-bar") as HTMLElement
        if (timerBar) timerBar.classList.remove("hidden")

        for (let f = 0; f < frames; f++) {
            const ratio = (frames - f) / frames
            this.timer.style.width = `${ratio * 100}%`
            yield
        }

        // this.playSe()
        return { type: "timeout" }
    }

    private reset() {
        this.box.classList.add("hidden")
        this.box.classList.remove("text-box--done", "text-box--typing", "text-box--flowing")
        this.name.innerText = ""
        this.name.classList.add("hidden")
        this.text.innerText = ""
        this.option.innerHTML = ""
        this.timer.style.width = "100%"
        const timerBar = this.box.querySelector(".timer-bar") as HTMLElement
        if (timerBar) timerBar.classList.add("hidden")
    }

    private selectOption(num: number) {
        this.option.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"))
        this.option.querySelector(`:nth-child(${num + 1})`)?.classList.add("selected")
    }

    private *saySingle(text: string, { name = "", charInterval = 2, canSkip = true }: TalkConfig) {
        this.name.innerHTML = name
        this.name.classList.toggle("hidden", name === "")
        this.text.innerHTML = ""

        this.box.classList.remove("text-box--done")
        this.box.classList.add("text-box--typing")

        yield* this.typeText(text, charInterval, canSkip)

        this.box.classList.remove("text-box--typing")
        this.box.classList.add("text-box--done")

        yield* this.wait()
    }

    // aliveがfalseを返したら打つのをやめる(flowが箱を譲ったとき)
    private *typeText(text: string, interval: number, canSkip: boolean, alive: () => boolean = () => true) {
        const tokens = text.match(/<[^>]+>|[\s\S]/g) ?? []
        let revealed = ""

        for (const token of tokens) {
            revealed += token
            this.text.innerHTML = revealed

            if (token.startsWith("<")) continue

            if (token.trim() !== "") {
                // this.playSe()
            }

            for (let f = 0; f < interval; f++) {
                yield
                if (!alive()) return

                if (canSkip && (this.isOkPushed() || this.input.isPushed("cancel") || this.isFastForwarding())) {
                    this.text.innerHTML = text
                    yield
                    return
                }
            }
        }
    }

    private *wait() {
        while (!(this.isOkPushed() || this.input.isPushed("cancel") || this.isFastForwarding())) yield
        yield
    }

    /**
     * テキストボックスを表示し、fadeIn アニメーションを再発火させる
     */
    private show() {
        this.box.classList.remove("hidden")

        // CSS アニメーションを一度リセットして強制リフロー（再描画）を起こす
        this.box.style.animation = "none"
        void this.box.offsetWidth // 強制リフロー
        this.box.style.animation = ""
    }
}
