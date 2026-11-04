import React, { FC } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";

const CustomKeyAvoidingView: FC<{
  children: React.ReactNode;
  ref?: any;
  /** iOS only: height of what sits above this view, e.g. the screen header. */
  keyboardVerticalOffset?: number;
}> = ({ children, ref, keyboardVerticalOffset = 0 }) => {
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={
        Platform.OS === "ios" ? keyboardVerticalOffset : 0
      }
    >
      <ScrollView
        ref={ref}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1 /*dont know if this is needed*/ }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default CustomKeyAvoidingView;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
