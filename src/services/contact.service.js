import ContactMessage from "../models/contactMessage.model.js";
import { ApiError } from "../utils/ApiError.js";

const submitContactMessage = async ({ fullName, email, subject, message }) => {
  if (!fullName || !email || !subject || !message) {
    throw new ApiError(400, "All fields are required.");
  }

  const contactMessage = await ContactMessage.create({
    fullName,
    email,
    subject,
    message,
  });

  return contactMessage;
};

export const contactService = {
  submitContactMessage,
};
