import { Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  paddingAll,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import {
  DEFAULT_KOTAEAI_WIDGET_PROPS,
  KOTAEAI_WIDGET_NAME,
  type KotaeaiWidgetProps,
} from '../lib/widgetTypes';

const KotaeaiStatusWidgetLayout = (
  props: KotaeaiWidgetProps,
  environment: WidgetEnvironment
) => {
  'widget';

  const isDark = environment?.colorScheme === 'dark';

  const bgColor = isDark ? '#1E1A18' : '#FAF6F1';
  const primaryColor = isDark ? '#F0836A' : '#E06D53';
  const pillBgColor = isDark ? '#322622' : '#FCECE7';
  const textColor = isDark ? '#F4EFEA' : '#26211F';
  const subTextColor = isDark ? '#B7ACA4' : '#6B5E57';
  const mutedColor = isDark ? '#8E837B' : '#8A7E77';
  const trackColor = isDark ? '#342D29' : '#EFE7DC';
  const treeBarColor = isDark ? '#69B596' : '#4E9A7B';

  const brandLabel = props?.brandLabel || 'Kotaeai';
  const headline = props?.headline || 'Kotaeai';
  const subtext = props?.subtext || '';
  const streakText = props?.isPrivacyMasked ? '' : props?.streakText || '';
  const treeEmoji = props?.treeEmoji || '🌱';
  const treeLabel = props?.isPrivacyMasked ? '' : props?.treeLabel || '';
  const treeFractionText = props?.isPrivacyMasked ? '' : props?.treeFractionText || '';
  const rawProgress = typeof props?.treeProgress === 'number' ? props.treeProgress : 0;
  const clampedProgress = rawProgress < 0 ? 0 : rawProgress > 1 ? 1 : rawProgress;
  const deepLinkUrl = props?.deepLinkUrl || 'couple-swipe-app://';

  const isHighlightedStatus =
    !props?.isPrivacyMasked &&
    (props?.statusKind === 'partner_answered' || props?.statusKind === 'both_completed');
  const headlineColor = isHighlightedStatus ? primaryColor : textColor;
  const showTreeRow = !props?.isPrivacyMasked && treeFractionText.length > 0;
  const treeSummary = treeLabel
    ? `${treeEmoji} ${treeLabel}  ${treeFractionText}`
    : `${treeEmoji} ${treeFractionText}`;

  return (
    <Column
      modifiers={[
        fillMaxSize(),
        background(bgColor),
        cornerRadius(20),
        paddingAll(14),
        openURL(deepLinkUrl),
      ]}
      verticalArrangement="center"
      horizontalAlignment="start"
    >
      <Row modifiers={[fillMaxWidth()]} verticalAlignment="center">
        <Text
          color={primaryColor}
          style={{ fontSize: 11, fontWeight: 'bold' }}
          maxLines={1}
        >
          {brandLabel}
        </Text>
        {streakText.length > 0 ? (
          <>
            <Spacer modifiers={[width(8)]} />
            <Row
              modifiers={[
                background(pillBgColor),
                cornerRadius(10),
                padding(7, 2, 7, 2),
              ]}
              verticalAlignment="center"
            >
              <Text
                color={primaryColor}
                style={{ fontSize: 10, fontWeight: 'bold' }}
                maxLines={1}
              >
                {streakText}
              </Text>
            </Row>
          </>
        ) : null}
      </Row>

      <Spacer modifiers={[height(6)]} />

      <Text
        color={headlineColor}
        style={{ fontSize: 15, fontWeight: 'bold' }}
        maxLines={2}
      >
        {props?.isPrivacyMasked ? `${treeEmoji} ${headline}` : headline}
      </Text>

      {subtext.length > 0 ? (
        <>
          <Spacer modifiers={[height(2)]} />
          <Text
            color={subTextColor}
            style={{ fontSize: 11, fontWeight: 'normal' }}
            maxLines={1}
          >
            {subtext}
          </Text>
        </>
      ) : null}

      {showTreeRow ? (
        <>
          <Spacer modifiers={[height(9)]} />
          <Text
            color={mutedColor}
            style={{ fontSize: 11, fontWeight: 'bold' }}
            maxLines={1}
          >
            {treeSummary}
          </Text>
          <Spacer modifiers={[height(4)]} />
          <LinearProgressIndicator
            progress={clampedProgress}
            color={treeBarColor}
            trackColor={trackColor}
            modifiers={[fillMaxWidth(), height(5), cornerRadius(3)]}
          />
        </>
      ) : null}
    </Column>
  );
};

const KotaeaiStatusWidget = createWidget<KotaeaiWidgetProps>(
  KOTAEAI_WIDGET_NAME,
  KotaeaiStatusWidgetLayout,
  DEFAULT_KOTAEAI_WIDGET_PROPS
);

export default KotaeaiStatusWidget;
