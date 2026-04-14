import { contactService } from "../services/contact.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const submit = asyncHandler(async (req, res) => {
  const contactMessage = await contactService.submitContactMessage(req.body);

  res.status(201).json({
    success: true,
    message: "Message submitted successfully.",
    data: {
      contactMessage,
    },
  });
});

export const contactController = {
  submit,
};
