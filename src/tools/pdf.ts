/**
 * PDF document generators. Each tool encodes its payload in a /pdf/<slug> link ;
 * the worker's /pdf route renders the PDF browser-side (no storage). See routes.ts.
 */
export interface PdfToolSpec {
  name: string;
  slug: string; // path under /public/tools/, e.g. "quittance/generate"
  title: string;
  description: string;
}

export const PDF_TOOLS: PdfToolSpec[] = [
  { name: "generate_quittance", slug: "quittance/generate", title: "Generate a rent receipt / quittance de loyer (PDF)",
    description: "Generate a rent receipt (or a partial-payment receipt). Fields: landlord_name, landlord_address, tenant_name, property_address, month (e.g. 'avril 2026'), rent, charges, paid. FR: quittance de loyer." },
  { name: "generate_etat_des_lieux", slug: "etat-des-lieux/generate", title: "Generate an inventory / etat des lieux (PDF)",
    description: "Generate a semi-filled, print-and-complete inventory report (decret 2016-382). Fields: landlord_name, property_type, tenant_names, rooms, property_address. FR: etat des lieux." },
  { name: "generate_conge", slug: "conge/generate", title: "Generate a notice to quit / conge (PDF)",
    description: "Generate a notice-to-quit letter (landlord or tenant). Fields: landlord_name, tenant_name, property_address, reason, effective_date. FR: lettre de conge / preavis." },
  { name: "generate_cautionnement", slug: "cautionnement/generate", title: "Generate a guarantee deed / acte de cautionnement (PDF)",
    description: "Generate a guarantor's guarantee deed. Fields: guarantor_name, tenant_name, landlord_name, property_address, rent, duration. FR: acte de cautionnement (garant)." },
  { name: "generate_avenant", slug: "avenant/generate", title: "Generate a lease amendment / avenant (PDF)",
    description: "Generate a lease amendment. Fields: landlord_name, tenant_name, property_address, object, effective_date. FR: avenant au bail." },
  { name: "generate_resiliation_amiable", slug: "resiliation-amiable/generate", title: "Generate a mutual lease termination / resiliation amiable (PDF)",
    description: "Generate a mutual lease-termination agreement. Fields: landlord_name, tenant_name, property_address, end_date. FR: resiliation amiable du bail." },
  { name: "generate_relance_impaye", slug: "relance-impaye/generate", title: "Generate an unpaid-rent reminder / relance impaye (PDF)",
    description: "Generate an unpaid-rent reminder letter. Fields: landlord_name, tenant_name, property_address, amount_due, period. FR: relance / mise en demeure loyer impaye." },
  { name: "generate_inventaire_mobilier", slug: "inventaire-mobilier/generate", title: "Generate a furniture inventory / inventaire du mobilier (PDF)",
    description: "Generate a furniture inventory (furnished lease). Fields: property_address, rooms/items. FR: inventaire du mobilier (bail meuble)." },
  { name: "generate_notice_information", slug: "notice-information/generate", title: "Generate the mandatory info notice / notice d'information (PDF)",
    description: "Generate the lease's mandatory information notice (loi ALUR). Fields: lease_type. FR: notice d'information annexe du bail." },
  { name: "generate_reparations_locatives", slug: "reparations-locatives/generate", title: "Generate the tenant repairs list / reparations locatives (PDF)",
    description: "Generate the list of repairs chargeable to the tenant (decret 87-712). Few or no fields required. FR: liste des reparations locatives." },
  { name: "generate_grille_vetuste", slug: "grille-vetuste/generate", title: "Generate a wear-and-tear grid / grille de vetuste (PDF)",
    description: "Generate a wear-and-tear (vetuste) grid. Few or no fields required. FR: grille de vetuste." },
  { name: "generate_charges_recuperables", slug: "charges-recuperables/generate", title: "Generate the recoverable charges list / charges recuperables (PDF)",
    description: "Generate the list of recoverable charges (decret 87-713). Few or no fields required. FR: charges recuperables." },
  { name: "generate_bordereau_restitution", slug: "depot-garantie/bordereau", title: "Generate a deposit restitution slip / bordereau (PDF)",
    description: "Generate the security-deposit restitution slip. Fields: landlord_name, tenant_name, property_address, deposit_amount, retentions. FR: bordereau de restitution du depot." },
];

export const PDF_SLUGS = new Set(PDF_TOOLS.map((t) => t.slug));
