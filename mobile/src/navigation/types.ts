export type AuthStackParamList = {
  SignIn: undefined;
  SignUp: undefined;
  VerifyEmail: { email: string };
  Legal: { document: "terms" | "privacy" };
};

export type OnboardingStackParamList = {
  Onboarding: undefined;
  Walkthrough: undefined;
};

export type RootStackParamList = {
  Tabs: undefined;
  ClientDetail: { clientId: string };
  BenchmarkDetail: { benchmarkId: string };
  WorkoutThread: { threadId: string };
  Account: undefined;
  Wearables: undefined;
  Legal: { document: "terms" | "privacy" };
};

export type TabParamList = {
  Log: undefined;
  Ask: undefined;
  Stats: undefined;
  Feed: undefined;
  Coach: undefined;
};
