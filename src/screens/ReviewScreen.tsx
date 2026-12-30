import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/RootStack';
import { explainRequest } from '../explain/explainRequest';
import { isMalformedSiwe, type SiweFields } from '../wallet/siwe';
import { appendHistory } from '../wallet/historyStore';
import { buildReview } from '../review/buildReview';
import {
  completeDemoSign,
  completeDryRun,
  rejectMalformedSiwe,
  rejectSessionAuth,
  rejectSessionRequest,
} from '../wallet/requestActions';
import { getState, setState, subscribe } from '../state/appState';
import { Button } from '../ui/Button';
import { FadeIn } from '../ui/motion';
import { RiskRow } from '../ui/RiskRow';
import { Screen } from '../ui/Screen';
import { color, lift, radius, space, type } from '../ui/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Review'>;

const EMPTY_SIWE: SiweFields = {
  domain: undefined,
  address: undefined,
  statement: undefined,
  uri: undefined,
  chain: undefined,
  nonce: undefined,
  issuedAt: undefined,
  expiration: undefined,
};

const SIWE_LABELS: Record<keyof SiweFields, string> = {
  domain: 'Domain',
  address: 'Address',
  statement: 'Statement',
  uri: 'URI',
  chain: 'Chain',
  nonce: 'Nonce',
  issuedAt: 'Issued',
  expiration: 'Expires',
};

export default function ReviewScreen({ navigation }: Props) {
  const [snapshot, setSnapshot] = useState(getState);
  const [showRaw, setShowRaw] = useState(false);
  const [explainText, setExplainText] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);

  useEffect(() => subscribe(() => setSnapshot(getState())), []);

  const request = snapshot.pendingRequest;
  const auth = snapshot.pendingAuth;
  const siweFields = (auth?.fields as SiweFields | undefined) ?? EMPTY_SIWE;
  const siweKeys: (keyof SiweFields)[] = [
    'domain',
    'address',
    'statement',
    'uri',
    'chain',
    'nonce',
    'issuedAt',
    'expiration',
  ];

  useEffect(() => {
    if (auth && isMalformedSiwe(siweFields)) {
      void rejectMalformedSiwe(auth.id);
    }
  }, [auth, siweFields]);

  const review = auth
    ? buildReview({
        method: 'session_authenticate',
        siweFields,
      })
    : request
      ? buildReview({
          method: request.method,
          params: request.params,
          chainId: request.chainId,
        })
      : null;

  const method = review?.method ?? '';
  const summary = review?.title ?? 'Could not decode';
  const risks = review?.risks ?? [];
  const typed = review?.typed ?? null;
  const raw = review?.raw ?? '';
  const fields = review?.fields ?? [];

  async function onReject(): Promise<void> {
    if (auth && isMalformedSiwe(siweFields)) {
      await rejectMalformedSiwe(auth.id);
      const row = {
        id: String(auth.id),
        at: Date.now(),
        method: 'session_authenticate',
        dappUrl: auth.dappUrl,
        summary: 'Malformed SIWE.',
        risks: [],
        outcome: 'malformed' as const,
      };
      await appendHistory(row);
      setState({ pendingAuth: null, history: [...getState().history, row] });
      navigation.goBack();
      return;
    }
    if (auth) {
      await rejectSessionAuth(auth.id);
      const row = {
        id: String(auth.id),
        at: Date.now(),
        method: 'session_authenticate',
        dappUrl: auth.dappUrl,
        summary,
        risks: risks.map(item => item.label),
        outcome: 'rejected' as const,
      };
      await appendHistory(row);
      setState({ pendingAuth: null, history: [...getState().history, row] });
      navigation.goBack();
      return;
    }
    if (!request) {
      return;
    }
    await rejectSessionRequest({ topic: request.topic, id: request.id });
    const row = {
      id: String(request.id),
      at: Date.now(),
      method,
      dappUrl: request.dappUrl,
      summary,
      risks: risks.map(item => item.label),
      outcome: 'rejected' as const,
    };
    await appendHistory(row);
    setState({ pendingRequest: null, history: [...getState().history, row] });
    navigation.goBack();
  }

  async function onExplain(): Promise<void> {
    setExplaining(true);
    const result = await explainRequest({
      decode: { kind: review?.decode.kind ?? 'undecoded' },
      risks,
      method: method || 'session_authenticate',
      dappUrl: request?.dappUrl ?? auth?.dappUrl ?? '',
    });
    setExplainText(result.summary);
    setExplaining(false);
  }

  async function onDryRun(): Promise<void> {
    if (auth) {
      await rejectSessionAuth(auth.id, 'Dry-run only. No signature was returned.');
      const row = {
        id: String(auth.id),
        at: Date.now(),
        method: 'session_authenticate',
        dappUrl: auth.dappUrl,
        summary,
        risks: risks.map(item => item.label),
        outcome: 'dry-run' as const,
      };
      await appendHistory(row);
      setState({ pendingAuth: null, history: [...getState().history, row] });
      navigation.goBack();
      return;
    }
    if (!request) {
      return;
    }
    await completeDryRun({ topic: request.topic, id: request.id }, method, request.params);
    const row = {
      id: String(request.id),
      at: Date.now(),
      method,
      dappUrl: request.dappUrl,
      summary,
      risks: risks.map(item => item.label),
      outcome: 'dry-run' as const,
    };
    await appendHistory(row);
    setState({ pendingRequest: null, history: [...getState().history, row] });
    navigation.goBack();
  }

  async function onDemoSign(): Promise<void> {
    if (!request) {
      return;
    }
    setSignError(null);
    try {
      await completeDemoSign({ topic: request.topic, id: request.id }, method, request.params);
    } catch {
      setSignError('Local signer failed. Nothing was sent to Sepolia.');
      return;
    }
    const row = {
      id: String(request.id),
      at: Date.now(),
      method,
      dappUrl: request.dappUrl,
      summary,
      risks: risks.map(item => item.label),
      outcome: 'demo-sign' as const,
    };
    await appendHistory(row);
    setState({ pendingRequest: null, history: [...getState().history, row] });
    navigation.goBack();
  }

  return (
    <Screen
      scroll
      footer={
        <>
          <Button
            role="destructive"
            label="Reject"
            onPress={() => {
              void onReject();
            }}
          />
          {request && snapshot.demoSignerEnabled ? (
            <Button
              role="secondary"
              label="Demo sign"
              onPress={() => {
                void onDemoSign();
              }}
            />
          ) : null}
          {(request || auth) && !snapshot.demoSignerEnabled ? (
            <Button
              role="secondary"
              label="Dry-run"
              onPress={() => {
                void onDryRun();
              }}
            />
          ) : null}
        </>
      }
    >
      <FadeIn>
        <View style={styles.card}>
          <Text style={styles.kicker}>Request</Text>
          <Text style={styles.summary}>{summary}</Text>
          {request?.dappUrl || auth?.dappUrl ? (
            <Text style={styles.meta}>{request?.dappUrl ?? auth?.dappUrl}</Text>
          ) : null}
        </View>
      </FadeIn>
      {review?.plainSummary ? (
        <FadeIn delay={40}>
          <Text style={styles.plain}>{review.plainSummary}</Text>
        </FadeIn>
      ) : null}
      {fields.length > 0 ? (
        <FadeIn delay={50}>
          <View style={styles.card}>
            {fields.map(field => (
              <Text key={`${field.label}:${field.value}`} style={styles.meta}>
                {field.label}: {field.value}
              </Text>
            ))}
          </View>
        </FadeIn>
      ) : null}
      {auth ? (
        <FadeIn delay={60}>
          <View style={styles.card}>
            {siweKeys.map(key =>
              siweFields[key] ? (
                <Text key={key} style={styles.meta}>
                  {SIWE_LABELS[key]}: {siweFields[key]}
                </Text>
              ) : null,
            )}
          </View>
        </FadeIn>
      ) : null}
      {typed ? (
        <FadeIn delay={60}>
          <View style={styles.card}>
            {typed.name ? <Text style={styles.meta}>Name: {typed.name}</Text> : null}
            {typed.verifyingContract ? (
              <Text style={styles.meta}>Verifying contract: {typed.verifyingContract}</Text>
            ) : null}
            {typed.chainId ? <Text style={styles.meta}>Chain: {typed.chainId}</Text> : null}
            {typed.primaryType ? (
              <Text style={styles.meta}>Primary type: {typed.primaryType}</Text>
            ) : null}
          </View>
        </FadeIn>
      ) : null}
      {risks.length > 0 ? (
        <FadeIn delay={100}>
          <View style={styles.stack}>
            {risks.map(row => (
              <RiskRow key={row.code} label={row.label} severity={row.severity} />
            ))}
          </View>
        </FadeIn>
      ) : null}
      <Button
        role="ghost"
        label={explaining ? 'Explaining…' : 'Explain'}
        loading={explaining}
        onPress={() => {
          void onExplain();
        }}
      />
      {explainText ? <Text style={styles.explain}>{explainText}</Text> : null}
      {signError ? <Text style={styles.meta}>{signError}</Text> : null}
      <Button
        role="ghost"
        label={showRaw ? 'Hide raw' : typed ? 'Raw JSON' : 'Raw hex'}
        onPress={() => {
          setShowRaw(current => !current);
        }}
      />
      {showRaw ? (
        <Text selectable style={styles.hex}>
          {raw}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderRadius: radius,
    padding: space[3],
    gap: 8,
    ...lift,
  },
  kicker: {
    ...type.footnote,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  summary: {
    ...type.headline,
  },
  meta: {
    ...type.subhead,
  },
  plain: {
    ...type.body,
  },
  explain: {
    ...type.body,
  },
  hex: {
    ...type.footnote,
  },
  stack: {
    gap: 8,
  },
});
