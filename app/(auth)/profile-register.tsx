import CustomKeyAvoidingView from "@/components/CustomKeyAvoid";
import {refreshSupportSummary} from "@/queries/supportQueries";
import AddressInput from "@/components/inputs/AddressInput";
import { useAuthGuard } from "@/hooks/useAuthGuard";
import api from "@/lib/axios";
import { ProfileSchema } from "@/schemas/authSchema";
import { useAppStore } from "@/store/useAppStore";
import { NewUser, UserAddress } from "@/types/user";
import { openGallery } from "@/utils/helpers/imagePicker";
import { UPLOAD_TIMEOUT_MS } from "@/utils/helpers/network";
import { validateForm } from "@/utils/helpers/validateForm";
import { Ionicons } from "@expo/vector-icons";
import { isAxiosError } from "axios";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { Dropdown } from "react-native-element-dropdown";
import { SafeAreaView } from "react-native-safe-area-context";

function ContactVerificationRow({
  icon,
  label,
  value,
  verified,
  onPress,
}: {
  icon: "phone-portrait-outline" | "mail-outline";
  label: string;
  value: string | null;
  verified: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      className="flex-row items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 active:bg-gray-100"
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={[label, value, verified ? "Verified" : "Verify"].filter(Boolean).join(", ")}
      disabled={!onPress}
      onPress={onPress}
    >
      <View className="h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white">
        <Ionicons name={icon} size={18} color="#ED8718" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-gray-800">{label}</Text>
        {!!value && <Text className="text-sm text-gray-600">{value}</Text>}
      </View>
      <View className="flex-row items-center gap-1">
        {verified && <Ionicons name="checkmark-circle-outline" size={16} color="#ED8718" />}
        <Text className="text-xs font-semibold text-gray-700">
          {verified ? "Verified" : "Verify"}
        </Text>
        {onPress && <Ionicons name="chevron-forward" size={15} color="#ED8718" />}
      </View>
    </Pressable>
  );
}

export default function ProfileRegistration() {
  const [form, setForm] = useState<Omit<NewUser, "email">>({
    fullName: "",
    address: null,
    gender: "",
    profilePictureUrl: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { isAuthenticated } = useAuthGuard();
  const [selectedAsset, setSelectedAsset] = useState<any>(null);
  const setLoading = useAppStore((state) => state.setLoading);
  const loading = useAppStore((state) => state.isLoading);
  const email = useAppStore((state) => state.email);
  const emailVerified = useAppStore((state) => state.emailVerified);
  const phoneNumber = useAppStore((state) => state.phoneNumber);
  const phoneVerified = useAppStore((state) => state.phoneVerified);

  const pickProfilePic = async () => {
    const result = await openGallery();
    if (result && !result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setSelectedAsset(asset);
      setForm({ ...form, profilePictureUrl: asset.uri });
    }
  };
  const onFormChange = (name: string, value: string) => {
    setForm({ ...form, [name]: value });
  };

  const onAddressChange = useCallback((address: UserAddress) => {
    setForm((prev) => ({ ...prev, address }));
  }, []);

  const onSubmit = async () => {
    if (!phoneVerified || !emailVerified) {
      router.push({pathname: "/(auth)/verify-contact", params: {kind: phoneVerified ? "email" : "phone"}});
      return;
    }
    const result = validateForm(ProfileSchema, {
      fullName: form.fullName,
      address: form.address?.fullAddress,
      street: form.address?.street,
      barangay: form.address?.barangay,
      city: form.address?.city,
      province: form.address?.province,
    });
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    if (!isAuthenticated()) return;

    setLoading(true);
    const formData = new FormData();
    formData.append("fullName", form.fullName.trim());
    formData.append("gender", form.gender);
    if (form.address) {
      formData.append("addressName", form.address.name);
      formData.append("addressFullAddress", form.address.fullAddress);
      formData.append("addressLat", String(form.address.coords.lat));
      formData.append("addressLng", String(form.address.coords.lng));
      if (form.address.street)
        formData.append("addressStreet", form.address.street);
      if (form.address.barangay)
        formData.append("addressBarangay", form.address.barangay);
      if (form.address.city) formData.append("addressCity", form.address.city);
      if (form.address.province)
        formData.append("addressProvince", form.address.province);
    }

    if (selectedAsset) {
      formData.append("profilePicture", {
        uri: selectedAsset.uri,
        type: selectedAsset.mimeType || "image/jpeg",
        name: selectedAsset.fileName || "profile.jpg",
      } as any);
    }

    try {
      const response = await api.post("/profile/register-profile", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          Authorization: `Bearer ${useAppStore.getState().token}`,
        },
        timeout: UPLOAD_TIMEOUT_MS,
      });

      if (response.data.success) {
        const user = response.data.user;

        useAppStore.getState().setAuthData({
          name: user.fullName,
          email: user.email,
          registrationStep: user.registrationStep ?? 2,
          approvalStatus: user.approvalStatus ?? "pending",
          profilePictureUrl: user.profilePictureUrl,
          address: user.address,
          gender: user.gender,
        });

        // Profile done: support chat becomes available.
        refreshSupportSummary();
        router.replace("/(auth)/face-verification" as Href);
      }
    } catch (error) {
      console.error("Error registering profile:", error);
      if (isAxiosError(error) && error.response?.status === 409) {
        const kind = error.response.data?.code === "PHONE_NOT_VERIFIED" ? "phone" : "email";
        router.push({pathname: "/(auth)/verify-contact", params: {kind}});
        return;
      }
      const message = isAxiosError(error)
        ? error.response?.data?.message || error.response?.data?.error
        : undefined;
      Alert.alert(
        "Error",
        message || "Failed to register profile. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }}>
      <CustomKeyAvoidingView>
        <View className="flex-1 gap-6 p-6">
          <View className="items-center gap-3">
            <Pressable
              className="items-center justify-center border rounded-full size-40 border-lightPrimary active:border-2"
              onPress={pickProfilePic}
            >
              {form.profilePictureUrl ? (
                <View className="items-center justify-center bg-gray-100 rounded-full size-36">
                  <Image
                    source={{ uri: form.profilePictureUrl }}
                    style={{ width: 120, height: 120, borderRadius: 999 }}
                    contentFit="cover"
                  />
                  <Pressable
                    className="absolute right-0 p-1 bg-white rounded-full top-2"
                    onPress={() =>
                      setForm((prev) => ({ ...prev, profilePictureUrl: "" }))
                    }
                  >
                    <Ionicons name="close-outline" size={20} color="red" />
                  </Pressable>
                </View>
              ) : (
                <View className="items-center justify-center bg-gray-100 rounded-full size-36">
                  <Ionicons name="camera" size={24} color="#FFA840" />
                </View>
              )}
            </Pressable>
            <Text className="text-lg font-bold text-gray-700">Profile</Text>
          </View>

          <View className="gap-2">
            <Text className="text-sm font-medium text-gray-700">
              Full Name <Text className="text-red-500">*</Text>
            </Text>
            <TextInput
              value={form.fullName}
              onChangeText={(text) => onFormChange("fullName", text)}
              placeholder="Enter Name"
              placeholderTextColor="#9CA3AF"
              className={`p-4 text-base bg-gray-100 rounded-lg ${errors.fullName ? "border border-red-500" : ""
                }`}
            />
            {errors.fullName && (
              <Text className="ml-2 text-xs text-red-500">
                {errors.fullName}
              </Text>
            )}
          </View>

          <View className="gap-3">
            <ContactVerificationRow
              icon="phone-portrait-outline"
              label="Mobile number"
              value={phoneNumber}
              verified={phoneVerified}
              onPress={phoneVerified ? undefined : () => router.push({
                pathname: "/(auth)/verify-contact",
                params: {kind: "phone"},
              })}
            />
            <ContactVerificationRow
              icon="mail-outline"
              label="Email address"
              value={email}
              verified={emailVerified}
              onPress={emailVerified ? undefined : () => router.push({
                pathname: "/(auth)/verify-contact",
                params: {kind: phoneVerified ? "email" : "phone"},
              })}
            />
          </View>

          <AddressInput
            value={form.address}
            onChange={onAddressChange}
            error={
              errors.address ||
                errors.street ||
                errors.barangay ||
                errors.city ||
                errors.province
                ? "All fields in address are required and must be valid."
                : undefined
            }
          />

          <View className="gap-2">
            <Text className="text-sm font-medium text-gray-700">
              Gender<Text className="text-red-500">*</Text>
            </Text>

            <Dropdown
              dropdownPosition="top"
              style={{
                backgroundColor: "#F3F4F6",
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderRadius: 10,
              }}
              placeholderStyle={{ color: "#9CA3AF" }}
              selectedTextStyle={{ color: "#111827" }}
              data={[
                { label: "Male", value: "male" },
                { label: "Female", value: "female" },
              ]}
              labelField="label"
              valueField="value"
              placeholder="Select Gender"
              value={form.gender}
              onChange={(item) => onFormChange("gender", item.value)}
            />
          </View>
          <View>
            <Pressable
              className="items-center py-4 my-2 rounded-lg bg-lightPrimary active:bg-darkPrimary"
              onPress={onSubmit}
              disabled={loading}
            >
              <Text className="text-base font-bold text-white">Create</Text>
            </Pressable>

            <Pressable
              onPress={() => router.replace("/(drawer)/book")}
              className="items-center py-4 my-2 bg-white border rounded-lg border-lightPrimary active:bg-gray-100"
            >
              <Text className="text-base font-bold text-lightPrimary">
                Skip for now
              </Text>
            </Pressable>
          </View>
        </View>
      </CustomKeyAvoidingView>
    </SafeAreaView>
  );
}
