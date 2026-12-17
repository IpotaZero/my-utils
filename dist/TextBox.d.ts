import type { DigitalInput } from "@ipota/input";
import type { LessThan } from "@ipota/my-utils";
export interface TalkConfig {
    name?: string;
    /** 1文字あたりの表示に要するフレーム数（既定値: 2。TextBoxのdefaultsで変えられる） */
    charInterval?: number;
    canSkip?: boolean;
}
/** flowの設定 */
export interface FlowConfig {
    name?: string;
    /** 1文字あたりの表示に要するフレーム数（省くとTextBoxのdefaultsの値） */
    charInterval?: number;
    /** 打ち終えてから次の台詞へ進むまでのフレーム数（既定値: 90） */
    hold?: number;
}
/** sayで省いた項目に使う値。名前は会話ごとに違うので含めない */
export type TalkDefaults = Omit<TalkConfig, "name">;
export type AskSelectResult<Length extends number> = {
    type: "select";
    index: LessThan<Length>;
};
export type AskCancelResult = {
    type: "cancel";
};
export type AskTimeoutResult = {
    type: "timeout";
};
export interface AskOptions {
    /** 質問タイトル・メッセージ（例: "ほんとに？"） */
    title?: string;
    /** キャンセル操作 (cancelキー) を許可するか */
    cancelable?: boolean;
    /** タイムアウトまでのフレーム数 (未指定の場合は無制限) */
    timeoutFrame?: number;
}
export type AskResult<Length extends number, O extends AskOptions> = AskSelectResult<Length> | (O["cancelable"] extends true ? AskCancelResult : never) | (O["timeoutFrame"] extends number ? AskTimeoutResult : never);
export declare class TextBox {
    private readonly input;
    /** sayで省いた項目に使う値。あとから書き換えてもよい(文字送りの速さの設定など) */
    defaults: TalkDefaults;
    /** trueの間は台詞を送り続ける(早送りのキーを押している間など)。canSkipがfalseの台詞も打ち終われば送る。選択肢では止まる */
    private readonly isFastForwarding;
    readonly box: HTMLDivElement;
    private readonly name;
    private readonly text;
    private readonly option;
    private readonly timer;
    private turn;
    private boxClickPending;
    constructor(input: DigitalInput.Reader<"ok" | "cancel" | "up" | "down" | "right" | "left">, 
    /** sayで省いた項目に使う値。あとから書き換えてもよい(文字送りの速さの設定など) */
    defaults?: TalkDefaults, 
    /** trueの間は台詞を送り続ける(早送りのキーを押している間など)。canSkipがfalseの台詞も打ち終われば送る。選択肢では止まる */
    isFastForwarding?: () => boolean);
    private isOkPushed;
    dispose(): void;
    get isShowing(): boolean;
    hide(): void;
    say(texts: readonly string[], config?: TalkConfig): Generator<undefined, void, unknown>;
    /**
     * 選択肢を表示して入力を待つ
     */
    ask<Length extends number, O extends AskOptions = AskOptions>(options: readonly string[] & {
        length: Length;
    }, { cancelable, title, timeoutFrame }?: O): Generator<void, AskResult<Length, O>, void>;
    /**
     * ボタンで送れない台詞を流す。textsを一つずつ打ち出しそれぞれholdフレーム置いて次へ進み最後に箱を閉じる。
     * 入力を待たないので歩かせるなどほかの処理と並べて回す。途中でsayかaskを始めるとそちらに箱を譲って黙って終わる。
     * 流している間の箱には text-box--flowing がつく
     */
    flow(texts: readonly string[], { name, charInterval, hold }?: FlowConfig): Generator<undefined, void, unknown>;
    private never;
    /**
     * ユーザーのキー選択入力を待つジェネレータ
     */
    private waitSelection;
    private waitCancel;
    /**
     * タイムアウトゲージを描画しながら時間をカウントするジェネレータ
     */
    private waitTimer;
    private reset;
    private selectOption;
    private saySingle;
    private typeText;
    private wait;
    /**
     * テキストボックスを表示し、fadeIn アニメーションを再発火させる
     */
    private show;
}
