import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { StockOpnameItem } from "./stock-opname-item.entity";

export type OpnameStatus = "DRAFT" | "COUNTING" | "APPROVED" | "POSTED" | "CANCELLED";

@Entity("stock_opnames")
export class StockOpname {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "opname_code", type: "varchar", length: 30, unique: true })
  opnameCode: string;

  @Column({ name: "opname_date", type: "date" })
  opnameDate: string;

  @Column({ type: "varchar", length: 20, default: "DRAFT" })
  status: OpnameStatus;

  @Column({ type: "text", nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp", default: () => "CURRENT_TIMESTAMP" })
  created_at: Date;

  @Column({ name: "created_by", type: "int", nullable: true })
  created_by: number | null;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp", default: () => "CURRENT_TIMESTAMP" })
  updated_at: Date;

  @Column({ name: "updated_by", type: "int", nullable: true })
  updated_by: number | null;

  @Column({ name: "approved_at", type: "timestamp", nullable: true })
  approvedAt: Date | null;

  @Column({ name: "approved_by", type: "int", nullable: true })
  approvedBy: number | null;

  @OneToMany(() => StockOpnameItem, (item) => item.stockOpname, {
    cascade: true,
  })
  items: StockOpnameItem[];
}

