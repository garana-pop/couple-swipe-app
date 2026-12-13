import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import i18n from '../i18n';
import { LIGHT_COLORS } from '../constants/theme';
import { captureAppException } from '../lib/sentry';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level fallback UI so unexpected render crashes never leave users on a blank screen.
 * Uses standalone warm colors + direct i18n lookup so it still renders even if context providers fail.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    captureAppException(error, {
      componentStack: errorInfo.componentStack ?? '',
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  private handleGoHome = () => {
    this.setState({ hasError: false }, () => {
      try {
        router.replace('/');
      } catch {
        // Ignore navigation errors when recovering from root failure
      }
    });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.safeArea}>
        <View style={styles.container}>
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Ionicons name="alert-circle-outline" size={34} color={LIGHT_COLORS.primary} />
            </View>
            <Text style={styles.title}>{i18n.t('errorBoundary.title')}</Text>
            <Text style={styles.body}>{i18n.t('errorBoundary.body')}</Text>

            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={this.handleRetry}
            >
              <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>{i18n.t('errorBoundary.retryBtn')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              activeOpacity={0.8}
              onPress={this.handleGoHome}
            >
              <Ionicons name="home-outline" size={17} color={LIGHT_COLORS.primaryDark} />
              <Text style={styles.secondaryBtnText}>{i18n.t('errorBoundary.homeBtn')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: LIGHT_COLORS.background,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: LIGHT_COLORS.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.border,
    padding: 26,
    alignItems: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: LIGHT_COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: LIGHT_COLORS.text,
    textAlign: 'center',
    marginBottom: 10,
  },
  body: {
    fontSize: 13.5,
    lineHeight: 21,
    color: LIGHT_COLORS.textMuted,
    textAlign: 'center',
    marginBottom: 22,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: LIGHT_COLORS.primary,
    paddingVertical: 13,
    borderRadius: 13,
    marginBottom: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: LIGHT_COLORS.primaryLight,
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.border,
  },
  secondaryBtnText: {
    color: LIGHT_COLORS.primaryDark,
    fontSize: 14,
    fontWeight: '700',
  },
});
