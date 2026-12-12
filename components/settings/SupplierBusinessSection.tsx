"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { BusinessSettings, SupplierSettings } from "@/types/settings";

interface SupplierBusinessSectionProps {
  supplier: SupplierSettings;
  business: BusinessSettings;
  onSave: (supplier: SupplierSettings, business: BusinessSettings) => void;
}

interface ValidationErrors {
  supplierName?: string;
  supplierCode?: string;
  supplierEmail?: string;
  businessEmail?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SupplierBusinessSection({
  supplier,
  business,
  onSave,
}: SupplierBusinessSectionProps) {
  const [supplierForm, setSupplierForm] = useState<SupplierSettings>(supplier);
  const [businessForm, setBusinessForm] = useState<BusinessSettings>(business);
  const [errors, setErrors] = useState<ValidationErrors>({});

  const isDirty =
    supplierForm.name !== supplier.name ||
    supplierForm.code !== supplier.code ||
    supplierForm.contactPerson !== supplier.contactPerson ||
    supplierForm.contactNumber !== supplier.contactNumber ||
    supplierForm.email !== supplier.email ||
    supplierForm.address !== supplier.address ||
    businessForm.businessName !== business.businessName ||
    businessForm.ownerName !== business.ownerName ||
    businessForm.contactNumber !== business.contactNumber ||
    businessForm.email !== business.email;

  function handleReset() {
    setSupplierForm(supplier);
    setBusinessForm(business);
    setErrors({});
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isDirty) return;

    const nextErrors: ValidationErrors = {};
    const trimmedSupplierName = supplierForm.name.trim();
    const trimmedSupplierCode = supplierForm.code.trim();
    const trimmedSupplierEmail = supplierForm.email.trim();
    const trimmedBusinessEmail = businessForm.email.trim();

    if (trimmedSupplierName.length === 0) {
      nextErrors.supplierName = "Supplier name is required.";
    }
    if (trimmedSupplierCode.length === 0) {
      nextErrors.supplierCode = "Supplier reference/code is required.";
    }
    if (
      trimmedSupplierEmail.length > 0 &&
      !EMAIL_PATTERN.test(trimmedSupplierEmail)
    ) {
      nextErrors.supplierEmail = "Enter a valid supplier email address.";
    }
    if (
      trimmedBusinessEmail.length > 0 &&
      !EMAIL_PATTERN.test(trimmedBusinessEmail)
    ) {
      nextErrors.businessEmail = "Enter a valid business email address.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    onSave(
      {
        name: trimmedSupplierName,
        code: trimmedSupplierCode,
        contactPerson: supplierForm.contactPerson.trim(),
        contactNumber: supplierForm.contactNumber.trim(),
        email: trimmedSupplierEmail,
        address: supplierForm.address.trim(),
      },
      {
        businessName: businessForm.businessName.trim(),
        ownerName: businessForm.ownerName.trim(),
        contactNumber: businessForm.contactNumber.trim(),
        email: trimmedBusinessEmail,
      }
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Supplier &amp; Business Information</CardTitle>
            <CardDescription>
              Edit tracked supplier details and your optional distributor
              business profile. Updates are saved with the active ledger storage.
            </CardDescription>
          </div>
          <StatusBadge tone="settled">Available Now</StatusBadge>
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Supplier Information */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400">
              Supplier Information
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="supplier-name"
                label="Supplier / Company name"
                required
                error={errors.supplierName}
              >
                <Input
                  id="supplier-name"
                  type="text"
                  value={supplierForm.name}
                  hasError={Boolean(errors.supplierName)}
                  onChange={(e) => {
                    setSupplierForm({ ...supplierForm, name: e.target.value });
                    if (errors.supplierName) {
                      setErrors((prev) => ({
                        ...prev,
                        supplierName: undefined,
                      }));
                    }
                  }}
                />
              </FormField>

              <FormField
                id="supplier-code"
                label="Supplier reference"
                required
                error={errors.supplierCode}
              >
                <Input
                  id="supplier-code"
                  type="text"
                  value={supplierForm.code}
                  hasError={Boolean(errors.supplierCode)}
                  onChange={(e) => {
                    setSupplierForm({ ...supplierForm, code: e.target.value });
                    if (errors.supplierCode) {
                      setErrors((prev) => ({
                        ...prev,
                        supplierCode: undefined,
                      }));
                    }
                  }}
                />
              </FormField>

              <FormField
                id="supplier-contact-person"
                label="Contact person"
                hint="Optional"
              >
                <Input
                  id="supplier-contact-person"
                  type="text"
                  placeholder="Optional primary contact name"
                  value={supplierForm.contactPerson}
                  onChange={(e) =>
                    setSupplierForm({
                      ...supplierForm,
                      contactPerson: e.target.value,
                    })
                  }
                />
              </FormField>

              <FormField
                id="supplier-contact"
                label="Phone number"
                hint="Optional"
              >
                <Input
                  id="supplier-contact"
                  type="tel"
                  placeholder="e.g., +91 98765 43210"
                  value={supplierForm.contactNumber}
                  onChange={(e) =>
                    setSupplierForm({
                      ...supplierForm,
                      contactNumber: e.target.value,
                    })
                  }
                />
              </FormField>

              <FormField
                id="supplier-email"
                label="Email"
                hint="Optional"
                error={errors.supplierEmail}
              >
                <Input
                  id="supplier-email"
                  type="email"
                  placeholder="e.g., billing@supplier.example"
                  value={supplierForm.email}
                  hasError={Boolean(errors.supplierEmail)}
                  onChange={(e) => {
                    setSupplierForm({ ...supplierForm, email: e.target.value });
                    if (errors.supplierEmail) {
                      setErrors((prev) => ({
                        ...prev,
                        supplierEmail: undefined,
                      }));
                    }
                  }}
                />
              </FormField>

              <FormField
                id="supplier-address"
                label="Address"
                hint="Optional"
              >
                <Input
                  id="supplier-address"
                  type="text"
                  placeholder="Optional street, city, and state"
                  value={supplierForm.address}
                  onChange={(e) =>
                    setSupplierForm({
                      ...supplierForm,
                      address: e.target.value,
                    })
                  }
                />
              </FormField>
            </div>
          </div>

          {/* Business Information */}
          <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-slate-700/80">
            <h3 className="text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400">
              Business Information (Distributor)
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="business-name"
                label="Business name"
                hint="Optional"
              >
                <Input
                  id="business-name"
                  type="text"
                  placeholder="Optional distributor business name"
                  value={businessForm.businessName}
                  onChange={(e) =>
                    setBusinessForm({
                      ...businessForm,
                      businessName: e.target.value,
                    })
                  }
                />
              </FormField>

              <FormField
                id="business-owner"
                label="Business owner name"
                hint="Optional"
              >
                <Input
                  id="business-owner"
                  type="text"
                  placeholder="Optional owner / proprietor name"
                  value={businessForm.ownerName}
                  onChange={(e) =>
                    setBusinessForm({
                      ...businessForm,
                      ownerName: e.target.value,
                    })
                  }
                />
              </FormField>

              <FormField
                id="business-contact"
                label="Business contact number"
                hint="Optional"
              >
                <Input
                  id="business-contact"
                  type="tel"
                  placeholder="Optional contact number"
                  value={businessForm.contactNumber}
                  onChange={(e) =>
                    setBusinessForm({
                      ...businessForm,
                      contactNumber: e.target.value,
                    })
                  }
                />
              </FormField>

              <FormField
                id="business-email"
                label="Business email"
                hint="Optional"
                error={errors.businessEmail}
              >
                <Input
                  id="business-email"
                  type="email"
                  placeholder="Optional business email"
                  value={businessForm.email}
                  hasError={Boolean(errors.businessEmail)}
                  onChange={(e) => {
                    setBusinessForm({
                      ...businessForm,
                      email: e.target.value,
                    });
                    if (errors.businessEmail) {
                      setErrors((prev) => ({
                        ...prev,
                        businessEmail: undefined,
                      }));
                    }
                  }}
                />
              </FormField>
            </div>
          </div>

          <p className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
            Updating supplier or business details reflects immediately in the
            navigation shell and headers without altering historical transaction
            amounts, dates, or audit records.
          </p>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
            <Button
              type="button"
              variant="secondary"
              disabled={!isDirty}
              onClick={handleReset}
            >
              Cancel / Reset
            </Button>
            <Button type="submit" disabled={!isDirty}>
              Save Changes
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
