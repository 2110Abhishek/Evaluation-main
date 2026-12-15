import { Eye, EyeOff } from "lucide-react";
import React, { useState } from "react";
import { Input } from "./input";
import { Label } from "./label";

type passwordInputBoxProps = {
    title: string;
    name: string;
    id: string;
    placeholder?: string;
    value?: string | number | undefined;
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
    required: boolean;
}

export function PasswordInputBox({ title, name, id, placeholder, value, onChange, required }: passwordInputBoxProps) {
    const [show, setShow] = useState(false);

    const handleEyeClick = (e: React.MouseEvent) => {
        e.preventDefault();
        setShow(!show);
    };

    return (
        <div className="grid w-full items-center gap-2">
            <Label htmlFor={id}>
                {title}
                {required && <span className="text-red-500 font-thin">*</span>}
            </Label>

            <div className='relative'>
                <Input
                    required={required}
                    className="bg-white"
                    name={name}
                    id={id}
                    placeholder={placeholder}
                    value={value}
                    onChange={onChange}
                    type={show ? 'text' : 'password'}
                />
                <div className='flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2'>
                    <button
                        onClick={handleEyeClick}
                        className='text-gray-500'
                    >
                        {show ? <EyeOff strokeWidth={1.5} /> : <Eye strokeWidth={1.5} />}
                    </button>
                </div>
            </div>
        </div>
    )
}