/**
 * rAFに乗せて更新と描画を回す。
 * 更新はディスプレイのリフレッシュレートに関わらず固定fps相当のペースで呼ぶ。
 * 描画はdrawFpsを渡さなければrAFごとに1回。渡せばそのfps以下に間引き更新が進んでいないrAFでは描かない
 */
export declare class Looper {
    private readonly update;
    private draw;
    private updatedSinceDraw;
    private handlers;
    private renderHandlers;
    private frameHandlers;
    timeScale: number;
    constructor(fps: number, drawFps?: number);
    setFPS(fps: number): void;
    setDrawFPS(fps: number | undefined): void;
    start(): void;
    /**
     * 描画以外の更新処理を登録する。
     * ディスプレイのリフレッシュレートに関わらず固定fps相当のペースで実行される
     * (rAFの間隔が長い場合は帳尻を合わせるため1回のrAFで複数回呼ばれることがある)。
     */
    addHandler(handler: (timeScale: number) => void): void;
    /**
     * 描画処理を登録する。1回のrAFで多くても1回しか呼ばれない。
     * drawFpsを渡していなければrAFごとに必ず呼ばれる。渡していればそのfps以下で更新が進んだときだけ呼ばれる
     */
    addRenderHandler(handler: () => void): void;
    addFrameHandler(handler: () => void): void;
    private loop;
    private shouldDraw;
}
