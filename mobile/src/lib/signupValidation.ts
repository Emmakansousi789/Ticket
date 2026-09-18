import type { Role } from "../api/types";

/**
 * Pure, dependency-free signup form validation so it can be unit-tested under
 * Node without importing React Native. The API enforces the same rules (and
 * more) server-side; this just gives fast, friendly feedback before a request.
 */

export type SignupForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  role: Role;
  termsAccepted: boolean;
};

export type SignupErrors = Partial<
  Record<
    | "firstName"
    | "lastName"
    | "email"
    | "phone"
    | "password"
    | "confirmPassword"
    | "role"
    | "terms",
    string
  >
>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSignup(form: SignupForm): SignupErrors {
  const errors: SignupErrors = {};

  if (!form.firstName.trim()) errors.firstName = "First name is required";
  if (!form.lastName.trim()) errors.lastName = "Last name is required";

  const email = form.email.trim().toLowerCase();
  if (!email) errors.email = "Email is required";
  else if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email";

  if (form.phone.trim() && !/^[+0-9()\-\s]{7,40}$/.test(form.phone.trim())) {
    errors.phone = "Enter a valid phone number";
  }

  if (!form.password) errors.password = "Password is required";
  else if (form.password.length < 8) errors.password = "At least 8 characters";
  else if (form.password.length > 128) errors.password = "Too long";

  if (!form.confirmPassword) errors.confirmPassword = "Confirm your password";
  else if (form.password && form.password !== form.confirmPassword) {
    errors.confirmPassword = "Passwords do not match";
  }

  if (form.role !== "personal" && form.role !== "coach") {
    errors.role = "Choose a role";
  }

  if (!form.termsAccepted) errors.terms = "You must accept the Terms of Service";

  return errors;
}

export function isSignupValid(errors: SignupErrors): boolean {
  return Object.keys(errors).length === 0;
}
