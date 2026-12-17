/**
 * rAFに乗せて更新と描画を回す。
 * 更新はディスプレイのリフレッシュレートに関わらず固定fps相当のペースで呼ぶ。
 * 描画はdrawFpsを渡さなければrAFごとに1回。渡せばそのfps以下に間引き更新が進んでいないrAFでは描かない
 */
export class Looper {
    private readonly update: Pacer
    private draw: Pacer | undefined
    // 前回描いてから更新が進んだか
    private updatedSinceDraw = false

    private handlers: ((timeScale: number) => void)[] = []
    private renderHandlers: (() => void)[] = []
    private frameHandlers: (() => void)[] = []

    timeScale = 1

    constructor(fps: number, drawFps?: number) {
        // 1回のrAFで追いつく更新は5回まで。タブのバックグラウンド化などでelapsedが極端に伸びても更新を延々と続けない
        this.update = new Pacer(fps, 5)
        this.setDrawFPS(drawFps)
    }

    setFPS(fps: number) {
        this.update.setFPS(fps)
    }

    // 描画を間引くfps。undefinedならrAFごとに描く
    setDrawFPS(fps: number | undefined) {
        this.draw = fps === undefined ? undefined : new Pacer(fps, 1)
        this.draw?.reset(performance.now())
    }

    start() {
        const now = performance.now()
        this.update.reset(now)
        this.draw?.reset(now)
        requestAnimationFrame(() => this.loop())
    }

    /**
     * 描画以外の更新処理を登録する。
     * ディスプレイのリフレッシュレートに関わらず固定fps相当のペースで実行される
     * (rAFの間隔が長い場合は帳尻を合わせるため1回のrAFで複数回呼ばれることがある)。
     */
    addHandler(handler: (timeScale: number) => void) {
        this.handlers.push(handler)
    }

    /**
     * 描画処理を登録する。1回のrAFで多くても1回しか呼ばれない。
     * drawFpsを渡していなければrAFごとに必ず呼ばれる。渡していればそのfps以下で更新が進んだときだけ呼ばれる
     */
    addRenderHandler(handler: () => void) {
        this.renderHandlers.push(handler)
    }

    // rAFごとに必ず1回呼ぶ処理を登録する。描画を間引いていても呼ばれる。画面のリフレッシュレートを測るのに使う
    addFrameHandler(handler: () => void) {
        this.frameHandlers.push(handler)
    }

    private loop() {
        const now = performance.now()

        const steps = this.update.steps(now)
        for (let i = 0; i < steps; i++) this.handlers.forEach((h) => h(this.timeScale))
        if (0 < steps) this.updatedSinceDraw = true

        this.frameHandlers.forEach((h) => h())
        if (this.shouldDraw(now)) {
            this.updatedSinceDraw = false
            this.renderHandlers.forEach((h) => h())
        }

        requestAnimationFrame(() => this.loop())
    }

    private shouldDraw(now: number): boolean {
        if (!this.draw) return true
        return this.updatedSinceDraw && 0 < this.draw.steps(now)
    }
}

/**
 * 経過時間を数えて固定fps相当のペースで何回ぶん進めてよいかを返す。
 * 経過時間で数えるので画面のリフレッシュレート(60/90/120Hz)に関わらず同じペースになる
 */
class Pacer {
    private interval: number
    private last = 0

    // maxStepsは1回で進めてよい回数の上限
    constructor(
        fps: number,
        private readonly maxSteps: number,
    ) {
        this.interval = 1000 / fps
    }

    setFPS(fps: number) {
        this.interval = 1000 / fps
    }

    reset(now: number) {
        this.last = now
    }

    // nowまでに進めてよい回数
    steps(now: number): number {
        let steps = 0
        while (this.due(now) && steps < this.maxSteps) {
            // 基準時刻は間隔ぶんだけ進めてrAFの揺れのずれを溜めない
            this.last += this.interval
            steps++
        }
        // 上限まで進めても追いつけないほど遅れていたら諦めて今に合わせ直す
        if (this.due(now)) this.last = now
        return steps
    }

    // rAFの間隔の揺れで1回遅れないよう3msだけ早めに許す
    private due(now: number): boolean {
        return this.interval - 3 <= now - this.last
    }
}
