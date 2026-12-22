export { };

type ConsentValue = "granted" | "denied";

interface ConsentState {
    ad_storage: ConsentValue;
    ad_user_data: ConsentValue;
    ad_personalization: ConsentValue;
    analytics_storage: ConsentValue;
}

type Gtag = {
    (command: "consent", action: "default" | "update", params: ConsentState): void;
    (command: "event", eventName: string, params?: Record<string, unknown>): void;
};

type Clarity = {
    (...args: unknown[]): void;
    q?: IArguments[];
};

declare global {
    interface Window {
        dataLayer: IArguments[];
        gtag: Gtag;
        clarity: Clarity;
    }
}